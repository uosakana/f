from __future__ import annotations

import argparse
import importlib.util
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from scipy.io import loadmat

from config import load_config
from data_io import DataSelection, load_dataset, validate_input_data
from fit.model import calculate_currents, error_statistics, relative_errors, valid_error_mask
from fit.workflow import AnalysisOptions, AnalysisResult, run_analysis
from result.plot_results import plot_results
from result.save_results import save_adjusted_parameters, save_results


ROOT = Path(__file__).resolve().parent


def _load_local_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load module {name} from {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


load_data_module = _load_local_module("iv_load_data", ROOT / "io" / "load_data.py")


def _ask_yes_no(prompt: str, default: bool = False) -> bool:
    suffix = "Y/n" if default else "y/N"
    answer = input(f"{prompt} ({suffix}): ").strip().lower()
    if not answer:
        return default
    return answer in {"y", "yes", "是", "1", "true"}


def _open_file_dialog() -> Path | None:
    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception:
        return None

    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    filename = filedialog.askopenfilename(
        title="选择包含 JV/I-V 数据的文件",
        filetypes=[
            ("Data files", "*.xlsx *.xls *.csv"),
            ("Excel files", "*.xlsx *.xls"),
            ("CSV files", "*.csv"),
            ("All files", "*.*"),
        ],
    )
    root.destroy()
    if not filename:
        return None
    return Path(filename)


def _prompt_for_data(data_arg: Path | None, range_arg: str | None) -> tuple[Path | None, str | None]:
    if data_arg is not None:
        return data_arg, range_arg

    if not _ask_yes_no("Select a JV/I-V data file", default=False):
        raise ValueError("No data file selected. Use --data PATH, or --demo-data only for debugging.")

    data_path = _open_file_dialog()
    if data_path is None:
        raw_path = input("File dialog did not select a file. Paste a data file path, or press Enter to cancel: ").strip()
        if not raw_path:
            raise ValueError("No data file selected. Use --data PATH, or --demo-data only for debugging.")
        data_path = Path(raw_path.strip('"'))

    cell_range = range_arg
    if not cell_range:
        cell_range = input("Cell range for current-density data, for example A1:A81. Press Enter to read all numeric values: ").strip() or None
    return data_path, cell_range


def _params_from_history(path: Path) -> dict[str, np.ndarray]:
    if path.suffix.lower() == ".npz":
        with np.load(path) as data:
            values = np.asarray(data["params"], dtype=float).reshape(-1)
    elif path.suffix.lower() == ".mat":
        data = loadmat(path)
        if "params" not in data:
            raise ValueError(f"MAT file does not contain 'params': {path}")
        values = np.asarray(data["params"], dtype=float).reshape(-1)
    elif path.suffix.lower() == ".txt":
        parsed: list[float] = []
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            if "=" in line:
                parsed.append(float(line.split("=", 1)[1].split()[0]))
        values = np.asarray(parsed, dtype=float)
    else:
        raise ValueError(f"Unsupported history file type: {path.suffix}")

    if values.size != 4:
        raise ValueError(f"History file must contain four parameters, got {values.size}: {path}")
    lb = np.array([1e-12, 1e1, 1e4, 1e-10], dtype=float)
    ub = np.array([1e-5, 1e5, 1e10, 1e-5], dtype=float)
    return {
        "x0": np.clip(values, lb, ub),
        "lb": lb,
        "ub": ub,
        "scale_factors": np.array([1e-9, 1e3, 1e7, 1e-8], dtype=float),
    }


def _choose_history_file(output_dir: Path) -> Path | None:
    files = sorted(output_dir.glob("adjusted_params_*.npz")) + sorted(output_dir.glob("adjusted_params_*.mat"))
    if not files:
        return None
    print("Available history parameter files:")
    for idx, file in enumerate(files, start=1):
        print(f"{idx}: {file.name}")
    choice = input("Choose a file number, or 0 to cancel: ").strip()
    if not choice:
        return None
    index = int(choice)
    if index <= 0 or index > len(files):
        return None
    return files[index - 1]


def _interactive_adjustment(data_v, data_jd, params, config, *, save: bool, show: bool):
    adjusted = params.copy()
    factor = 1.0
    live_fig = None
    live_axes = None
    if show:
        plt.ion()
        live_fig, live_axes = plt.subplots(2, 1, figsize=(7, 8))
        live_fig.canvas.manager.set_window_title("交互式参数调整")

    def redraw(currents, rel):
        if live_fig is None or live_axes is None:
            return
        if not plt.fignum_exists(live_fig.number):
            return
        ax_fit, ax_err = live_axes
        ax_fit.clear()
        ax_err.clear()
        ax_fit.semilogy(data_v, np.maximum(np.abs(data_jd), 1e-20), "o", label="Measured", markersize=5)
        ax_fit.semilogy(data_v, np.maximum(np.abs(currents.total), 1e-20), "o", label="Fitted total", markersize=5)
        ax_fit.semilogy(data_v, np.maximum(np.abs(currents.diode), 1e-20), "--", label="Diode")
        ax_fit.semilogy(data_v, np.maximum(np.abs(currents.ohmic), 1e-20), "--", label="Ohmic")
        ax_fit.semilogy(data_v, np.maximum(np.abs(currents.nonohmic), 1e-20), "--", label="Non-ohmic")
        ax_fit.set_xlim(-0.5, 0.3)
        ax_fit.set_ylim(1e-11, 1e-3)
        ax_fit.set_xlabel("Voltage (V)")
        ax_fit.set_ylabel("Current density (A)")
        ax_fit.set_title(
            f"J0={adjusted[0]:.2e}, Rs={adjusted[1]:.2e}, "
            f"Rsh={adjusted[2]:.2e}, k={adjusted[3]:.2e}"
        )
        ax_fit.grid(True)
        ax_fit.legend(loc="best")

        valid = valid_error_mask(
            data_v,
            data_jd,
            voltage_zero_atol=config.fitting.voltage_zero_atol,
            current_noise_floor=config.fitting.current_noise_floor,
        )
        ax_err.bar(data_v[valid], rel[valid], width=0.006)
        ax_err.set_xlim(-0.5, 0.3)
        ax_err.set_xlabel("Voltage (V)")
        ax_err.set_ylabel("Relative error (%)")
        ax_err.set_title(f"Mean relative error: {np.mean(rel[valid]):.2f}%")
        ax_err.grid(True)
        live_fig.tight_layout()
        live_fig.canvas.draw_idle()
        plt.show(block=False)
        plt.pause(0.05)

    while True:
        currents = calculate_currents(data_v, adjusted, config)
        rel = relative_errors(currents.total, data_jd)
        valid = valid_error_mask(
            data_v,
            data_jd,
            voltage_zero_atol=config.fitting.voltage_zero_atol,
            current_noise_floor=config.fitting.current_noise_floor,
        )
        redraw(currents, rel)
        print("\nCurrent parameters:")
        print(f"J0={adjusted[0]:.2e}, Rs={adjusted[1]:.2e}, Rsh={adjusted[2]:.2e}, k={adjusted[3]:.2e}")
        print(f"Mean relative error: {np.mean(rel[valid]):.2f}%")
        print("1:+J0  2:-J0  3:+Rs  4:-Rs  5:+Rsh  6:-Rsh  7:+k  8:-k")
        print(f"9: change adjustment factor (current {factor:.2f})")
        print("0: finish")
        choice = input("Select action: ").strip()
        if choice == "0":
            fit_results = {"JD": currents.total, "relative_errors": rel, "resnorm": float(np.sum(rel**2))}
            figures = plot_results(data_v, data_jd, fit_results, currents, show=False)
            if save:
                save_results(data_v, data_jd, adjusted, fit_results, currents, figures)
                save_adjusted_parameters(adjusted)
            return adjusted, fit_results
        if choice == "9":
            value = input("New adjustment factor: ").strip()
            try:
                new_factor = float(value)
            except ValueError:
                print("Invalid number; keeping previous factor.")
                continue
            if new_factor > 0.0:
                factor = new_factor
            continue
        try:
            action = int(choice)
        except ValueError:
            print("Invalid choice.")
            continue
        if not 1 <= action <= 8:
            print("Invalid choice.")
            continue
        param_idx = (action - 1) // 2
        direction = 1.0 if action % 2 == 1 else -1.0
        adjusted[param_idx] += adjusted[param_idx] * 0.1 * factor * direction
        lower = np.array([1e-12, 1.0, 1e4, 1e-10], dtype=float)
        adjusted = np.maximum(adjusted, lower)


def _print_m_scan(results) -> None:
    if not results:
        return
    print("\nM-exponent scan:")
    for rank, result in enumerate(results, start=1):
        print(
            f"{rank}. m={result.m:.3g}, "
            f"mean={result.stats['mean']:.2f}%, "
            f"max={result.stats['max']:.2f}%, "
            f"J0={result.params[0]:.3e}, "
            f"Rs={result.params[1]:.3e}, "
            f"Rsh={result.params[2]:.3e}, "
            f"k={result.params[3]:.3e}"
        )
    best = results[0]
    print(
        "Best m candidate: "
        f"m={best.m:.3g} with mean error {best.stats['mean']:.2f}% "
        f"and max error {best.stats['max']:.2f}%."
    )


def _print_model_comparison(results) -> None:
    if not results:
        return
    print("\nLeakage model comparison:")
    for rank, result in enumerate(results, start=1):
        print(
            f"{rank}. {result.spec.name}: "
            f"BIC={result.bic:.2f}, "
            f"AIC={result.aic:.2f}, "
            f"mean={result.stats['mean']:.2f}%, "
            f"max={result.stats['max']:.2f}%, "
            f"free_params={result.free_parameter_count}"
        )
    best = results[0]
    print(f"Best model by BIC: {best.spec.name} ({best.spec.description}).")


def _print_analysis_notes(analysis: AnalysisResult) -> None:
    if not analysis.notes:
        return
    print("\nMechanism notes:")
    for note in analysis.notes:
        print(f"- {note}")


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Python migration of the MATLAB diode I-V fitting workflow.")
    parser.add_argument("--data", type=Path, help="xlsx/xls/csv file containing current-density data.")
    parser.add_argument("--demo-data", action="store_true", help="Use the built-in JV sample only for debugging.")
    parser.add_argument("--range", dest="cell_range", help="Excel-style cell range, for example A1:A81.")
    parser.add_argument("--sheet", dest="sheet_name", help="Excel sheet name or index. Ignored for CSV files.")
    parser.add_argument("--voltage-range", help="Excel-style voltage range, for example A1:A81.")
    parser.add_argument("--current-range", help="Excel-style current-density range, for example B1:B81.")
    parser.add_argument("--voltage-start", type=float, default=-1.0, help="Generated voltage start when only current range is provided.")
    parser.add_argument("--voltage-end", type=float, default=1.0, help="Generated voltage end when only current range is provided.")
    parser.add_argument("--voltage-step", type=float, default=0.01, help="Generated voltage step when only current range is provided.")
    parser.add_argument("--history", type=Path, help="Optional adjusted parameter file (.npz, .mat, or .txt).")
    parser.add_argument("--ask-history", action="store_true", help="Prompt for an adjusted parameter file from outputs/.")
    parser.add_argument("--save", action="store_true", help="Save result files under outputs/.")
    parser.add_argument("--interactive", action="store_true", help="Start manual parameter adjustment after fitting.")
    parser.add_argument("--show", action="store_true", help="Show matplotlib windows.")
    parser.add_argument("--no-show", action="store_true", help="Do not show matplotlib windows.")
    parser.add_argument("--no-prompt", action="store_true", help="Run without interactive prompts.")
    parser.add_argument("--analyze", action="store_true", help="Run m-exponent scan and leakage model comparison.")
    parser.add_argument("--scan-m", action="store_true", help="Run a quick scan of non-ohmic exponent m.")
    parser.add_argument("--m-values", nargs="+", type=float, default=[1.8, 2.0, 2.4, 2.8, 3.2], help="m values for --scan-m/--analyze.")
    parser.add_argument("--compare-models", action="store_true", help="Compare simplified leakage models.")
    return parser


def main() -> None:
    parser = build_arg_parser()
    args = parser.parse_args()
    if args.demo_data and args.data is not None:
        parser.error("Use either --data PATH or --demo-data, not both.")
    if args.no_prompt and not args.demo_data and args.data is None:
        parser.error("No data file provided. Use --data PATH, or --demo-data only for debugging.")

    output_dir = ROOT / "outputs"
    output_dir.mkdir(exist_ok=True)

    config = load_config()
    if args.demo_data:
        data_v, data_jd = load_data_module.sample_data()
    else:
        if args.no_prompt:
            data_path, cell_range = args.data, args.cell_range
        else:
            data_path, cell_range = _prompt_for_data(args.data, args.cell_range)
        dataset = load_dataset(
            DataSelection(
                path=data_path,
                sheet_name=args.sheet_name,
                cell_range=cell_range,
                voltage_range=args.voltage_range,
                current_range=args.current_range,
                voltage_start=args.voltage_start,
                voltage_end=args.voltage_end,
                voltage_step=args.voltage_step,
            )
        )
        data_v, data_jd = dataset.data_v, dataset.data_jd
        print(f"Loaded {dataset.source['points']} data points from {dataset.source['path']}.")
        print(f"Data load mode: {dataset.source['mode']}.")
    validate_input_data(data_v, data_jd)

    history = args.history
    if history is None and args.ask_history:
        history = _choose_history_file(output_dir)
    elif history is None and not args.no_prompt and _ask_yes_no("是否使用历史参数文件作为初始参数", default=False):
        history = _choose_history_file(output_dir)
        if history is None:
            print("未找到或未选择历史参数文件，将使用 Lambert W 估计初始参数。")

    if history is not None:
        print(f"Loading initial parameters from: {history}")
        params_meta = _params_from_history(history)
    else:
        params_meta = None

    analysis_options = AnalysisOptions(
        run_fit=True,
        scan_m=args.analyze or args.scan_m,
        compare_models=args.analyze or args.compare_models,
        m_values=tuple(args.m_values),
        quick_m_scan=True,
        warm_start_m_scan=True,
        fit_verbose=True,
        analysis_verbose=False,
    )
    analysis = run_analysis(data_v, data_jd, analysis_options, config, params_meta)
    if analysis.fit is None:
        raise RuntimeError("Fitting did not run.")

    optimized_params = analysis.fit.params
    fit_results = analysis.fit.fit_results
    currents = analysis.fit.currents
    config = analysis.fit.config
    figures = plot_results(data_v, data_jd, fit_results, currents, show=False)
    should_show = (args.show or not args.no_prompt) and not args.no_show
    if should_show:
        plt.show(block=False)
        plt.pause(0.1)

    stats = error_statistics(
        data_v,
        data_jd,
        fit_results["JD"],
        voltage_zero_atol=config.fitting.voltage_zero_atol,
        current_noise_floor=config.fitting.current_noise_floor,
    )
    print("\nFinal summary:")
    print(f"Mean relative error: {stats['mean']:.2f}%")
    print(f"Max relative error: {stats['max']:.2f}%")

    _print_m_scan(analysis.m_scan)
    _print_model_comparison(analysis.model_comparison)
    if args.analyze or args.scan_m or args.compare_models:
        _print_analysis_notes(analysis)

    should_save = args.save
    if not args.no_prompt and not should_save:
        should_save = _ask_yes_no("是否保存拟合结果", default=False)
    if should_save:
        save_results(data_v, data_jd, optimized_params, fit_results, currents, figures)

    should_adjust = args.interactive
    if not args.no_prompt and not should_adjust:
        should_adjust = _ask_yes_no("是否进入交互式参数调整模式", default=False)
    if should_adjust:
        _interactive_adjustment(data_v, data_jd, optimized_params, config, save=should_save, show=should_show)

    if should_show:
        print("显示拟合图像，关闭图像窗口后程序结束。")
        plt.show()


if __name__ == "__main__":
    main()

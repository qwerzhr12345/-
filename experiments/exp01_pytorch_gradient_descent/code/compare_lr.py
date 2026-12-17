"""汇总实验一三组学习率的训练曲线，生成对比图。

用法（在 code 目录的上级运行）：
    python code/compare_lr.py --results results --out results/compare_lr.png
只读取各组正式运行输出的 history.csv，不重新训练。
"""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

GROUPS = [("l1_lr001", 0.01), ("l1_lr01", 0.1), ("l1_lr05", 0.5)]


def read_history(path):
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return [int(r["epoch"]) for r in rows], [float(r["manual_loss"]) for r in rows]


def main():
    parser = argparse.ArgumentParser(description="实验一学习率对比图")
    parser.add_argument("--results", default="results")
    parser.add_argument("--out", type=Path, help="默认为结果目录下的 compare_lr.png")
    args = parser.parse_args()

    out = args.out or Path(args.results) / "compare_lr.png"
    fig, ax = plt.subplots(figsize=(7.6, 3.4))
    for name, lr in GROUPS:
        epochs, loss = read_history(Path(args.results) / name / "history.csv")
        ax.plot(epochs, loss, label=f"lr={lr:g}")
    ax.set_yscale("log")
    ax.axhline(0.1 ** 2, color="gray", ls=":", lw=1, label="noise variance = 0.01")
    ax.set(xlabel="Epoch", ylabel="MSE loss")
    ax.legend()
    ax.grid(alpha=0.25, which="both")
    fig.tight_layout()
    fig.savefig(out, dpi=220)
    plt.close(fig)
    print("已保存", out)


if __name__ == "__main__":
    main()

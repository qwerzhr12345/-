# -*- coding: utf-8 -*-
"""汇总实验二六组正式运行的历史曲线，生成对比图。

用法（在实验目录下）：python code/compare.py --results results
只读取 results/*/history.csv，不重新训练。
"""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


REG = [("l2_reg_base", "baseline lr=0.01, batch=32"),
       ("l2_reg_lr", "lr=0.1, batch=32"),
       ("l2_reg_batch", "lr=0.01, batch=128")]
BIN = [("l2_bin_base", "baseline lr=0.01, batch=32"),
       ("l2_bin_lr", "lr=0.1, batch=32"),
       ("l2_bin_batch", "lr=0.01, batch=128")]


def read(results, name):
    with (results / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    epoch = [int(r["epoch"]) for r in rows]
    train = [float(r["train_loss"]) for r in rows]
    val = [float(r["val_loss"]) for r in rows]
    acc = [float(r["val_accuracy"]) for r in rows if r.get("val_accuracy")]
    return epoch, train, val, acc


def plot_groups(results, groups, task):
    fig, axes = plt.subplots(1, 2, figsize=(8.6, 3.55))
    for name, label in groups:
        epoch, train, val, acc = read(results, name)
        axes[0].plot(epoch, train, label=label)
        axes[1].plot(epoch, acc if task == "bin" else val, label=label)
    for j, ax in enumerate(axes):
        ax.set_xlabel("Epoch")
        ax.grid(alpha=0.23)
        if task == "reg":
            ax.set_yscale("log")
            ax.axhline(0.04, color="gray", ls=":", lw=1)
            ax.set_ylabel(["Training MSE", "Validation MSE"][j])
        else:
            ax.set_ylabel(["Binary cross entropy", "Validation accuracy"][j])
    if task == "bin":
        for (name, _), line in zip(groups, list(axes[0].lines)):
            epoch, _, val, _ = read(results, name)
            axes[0].plot(epoch, val, ls="--", color=line.get_color(), lw=1.4)
        axes[0].set_title("Train (solid) / validation (dashed)", fontsize=10)
    fig.legend(*axes[1].get_legend_handles_labels(), loc="lower center",
               ncol=3, fontsize=9, frameon=False)
    fig.tight_layout(rect=(0, 0.10, 1, 1))
    fig.savefig(results / f"{task}_compare.png", dpi=220)
    plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path(__file__).resolve().parents[1] / "results",
                        help="各组运行目录的父目录，也用于保存汇总图")
    results = parser.parse_args().results
    plot_groups(results, REG, "reg")
    plot_groups(results, BIN, "bin")

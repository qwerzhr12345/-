# -*- coding: utf-8 -*-
"""汇总实验二六组正式运行的历史曲线，生成对比图。

用法（在 lab2 目录下）：python code/compare.py
只读取 results/*/history.csv，不重新训练。
"""
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"

REG = [("l2_reg_base", "baseline lr=0.01, batch=32"),
       ("l2_reg_lr", "lr=0.1, batch=32"),
       ("l2_reg_batch", "lr=0.01, batch=128")]
BIN = [("l2_bin_base", "baseline lr=0.01, batch=32"),
       ("l2_bin_lr", "lr=0.1, batch=32"),
       ("l2_bin_batch", "lr=0.01, batch=128")]


def read(name):
    with (RESULTS / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    epoch = [int(r["epoch"]) for r in rows]
    train = [float(r["train_loss"]) for r in rows]
    val = [float(r["val_loss"]) for r in rows]
    acc = [float(r["val_accuracy"]) for r in rows if r.get("val_accuracy")]
    return epoch, train, val, acc


def reg_curve():
    fig, ax = plt.subplots(figsize=(6.4, 4))
    for name, label in REG:
        epoch, _, val, _ = read(name)
        ax.plot(epoch, val, label=label)
    ax.set_yscale("log")
    ax.axhline(0.04, color="gray", ls=":", lw=1, label="noise level 0.2^2")
    ax.set(xlabel="Epoch", ylabel="validation MSE")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.25, which="both")
    fig.tight_layout()
    fig.savefig(RESULTS / "reg_compare.png", dpi=160)
    plt.close(fig)


def bin_curve():
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 3.8))
    for name, label in BIN:
        epoch, _, val, acc = read(name)
        axes[0].plot(epoch, val, label=label)
        axes[1].plot(epoch, acc, label=label)
    axes[0].set(xlabel="Epoch", ylabel="validation loss", title="(a) loss")
    axes[0].set_yscale("log")
    axes[1].set(xlabel="Epoch", ylabel="validation accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=7)
    fig.tight_layout()
    fig.savefig(RESULTS / "bin_compare.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    reg_curve()
    bin_curve()
    print("已生成", RESULTS / "reg_compare.png", "和", RESULTS / "bin_compare.png")

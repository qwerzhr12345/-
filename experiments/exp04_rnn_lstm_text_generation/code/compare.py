# -*- coding: utf-8 -*-
"""汇总实验四三组运行的训练曲线，生成对比图（只读 results/*/history.csv）。"""
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

RESULTS = Path(__file__).resolve().parent.parent / "results"
GROUPS = [("l4_rnn24", "RNN, seq=24"), ("l4_lstm24", "LSTM, seq=24"), ("l4_lstm48", "LSTM, seq=48")]


def read(name):
    with (RESULTS / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return ([int(r["epoch"]) for r in rows],
            [float(r["train_loss"]) for r in rows],
            [float(r["val_loss"]) for r in rows],
            [float(r["val_accuracy"]) for r in rows])


def main():
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 3.8))
    for name, label in GROUPS:
        epoch, train, val, acc = read(name)
        axes[0].plot(epoch, val, marker="o", ms=3, label=f"{label} val")
        axes[0].plot(epoch, train, ls="--", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, marker="o", ms=3, label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="character accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=7)
    fig.tight_layout()
    fig.savefig(RESULTS / "train_compare.png", dpi=160)
    plt.close(fig)
    print("ok")


if __name__ == "__main__":
    main()

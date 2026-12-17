# -*- coding: utf-8 -*-
"""汇总实验三各组的训练曲线，生成对比图（只读 results/*/history.csv）。"""
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

RESULTS = Path(__file__).resolve().parent.parent / "results"


def read(name):
    with (RESULTS / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return ([int(r["epoch"]) for r in rows],
            [float(r["train_loss"]) for r in rows],
            [float(r["val_loss"]) for r in rows],
            [float(r["val_accuracy"]) for r in rows])


def iris_compare():
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 3.8))
    for name, label in (("l3_iris16", "hidden=16"), ("l3_iris32", "hidden=32")):
        epoch, train, val, acc = read(name)
        axes[0].plot(epoch, val, label=f"{label} val")
        axes[0].plot(epoch, train, ls="--", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="validation accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=7)
    fig.tight_layout()
    fig.savefig(RESULTS / "iris_compare.png", dpi=160)
    plt.close(fig)


def image_compare():
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 3.8))
    for name, label in (("l3_mnist", "MNIST"), ("l3_cifar", "CIFAR-10")):
        epoch, train, val, acc = read(name)
        axes[0].plot(epoch, val, marker="o", label=f"{label} val")
        axes[0].plot(epoch, train, ls="--", marker="s", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, marker="o", label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="validation accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=7)
    fig.tight_layout()
    fig.savefig(RESULTS / "image_compare.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    iris_compare()
    image_compare()
    print("ok")

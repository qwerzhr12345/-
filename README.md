# 深度学习实验（2026 秋）· 实验报告与代码

内蒙古大学 电子信息工程学院 · 深度学习课程实验

- 姓名：朱泓睿　学号：0242122933　班级：24电信（产教）
- 专业：电子信息科学与技术（产教融合培养）

本仓库收录四个实验的**实验报告**（PDF 及 Word 源文件）、**补全后的完整代码**和**正式运行的图表与数据**；同时附有期末项目 **声径 SoundPath** 的演示与源码。

> 仓库地址：<https://github.com/qwerzhr12345/->

## 期末项目 · 声径 SoundPath

面向视障人士的端侧 AI 出行辅助 Web 应用：真实 YOLOv8n / YOLOv8s ONNX 模型在浏览器内推理，完成 13 类目标检测、单目测距、IoU 跟踪、三区风险分级、中文语音提醒，并把完整网站界面只读镜像到电脑。

- [项目说明、技术架构、指标与截图](final-project/README.md)
- [45 秒演示视频](final-project/demo.mp4)
- [可运行源码（含模型与 ORT）](final-project/soundpath/)
- [展示素材包（ZIP 下载）](final-project/SoundPath_展示素材包.zip)
- [可直接用于展示网页的项目简介](final-project/01_项目简介与亮点.md)

## 目录结构

```
.
├── README.md
├── requirements.txt
├── final-project/                         期末项目：声径 SoundPath
└── experiments/
    ├── exp01_pytorch_gradient_descent/        实验一 PyTorch 基础与梯度下降比较
    │   ├── report.pdf / report.docx
    │   ├── code/      lab1.py、lab_utils.py、compare_lr.py
    │   └── results/   l1_lr001、l1_lr01、l1_lr05、compare_lr.png
    ├── exp02_linear_logistic_regression/      实验二 多元线性回归与逻辑回归
    │   ├── report.pdf / report.docx
    │   ├── code/      lab2.py、lab_utils.py、compare.py
    │   └── results/   回归 3 组 + 分类 3 组（共 6 组）
    ├── exp03_mlp_cnn_classification/          实验三 全连接网络与卷积网络分类
    │   ├── report.pdf / report.docx
    │   ├── code/      lab3.py、lab_utils.py、compare.py、examples.py
    │   └── results/   l3_iris16、l3_iris32、l3_mnist、l3_cifar
    └── exp04_rnn_lstm_text_generation/        实验四 RNN 与 LSTM 字符级文本生成
        ├── report.pdf / report.docx
        ├── code/      lab4.py、lab_utils.py、compare.py、corpus.txt
        └── results/   l4_rnn24、l4_lstm24、l4_lstm48（含 generated.txt、vocab.json）
```

各组均保留正式运行时的参数 `config.json`、逐轮记录 `history.csv`、指标 `metrics.json` 和损失曲线。实验一记录更新前的损失，最终 MSE 则用第 100 次更新后的参数计算。实验二至四根据最低验证损失恢复模型，再评估测试集。

## 报告与复核材料

| 实验 | 报告 | 可核对的结果 |
| --- | --- | --- |
| 01 | [PDF](experiments/exp01_pytorch_gradient_descent/report.pdf) · [Word](experiments/exp01_pytorch_gradient_descent/report.docx) | [学习率对比](experiments/exp01_pytorch_gradient_descent/results/compare_lr.png) |
| 02 | [PDF](experiments/exp02_linear_logistic_regression/report.pdf) · [Word](experiments/exp02_linear_logistic_regression/report.docx) | [基线系数与原始尺度测试误差](experiments/exp02_linear_logistic_regression/results/l2_reg_base/coefficients.json) |
| 03 | [PDF](experiments/exp03_mlp_cnn_classification/report.pdf) · [Word](experiments/exp03_mlp_cnn_classification/report.docx) | [MNIST 错例](experiments/exp03_mlp_cnn_classification/results/mnist_examples.png) · [CIFAR-10 错例](experiments/exp03_mlp_cnn_classification/results/cifar_examples.png) |
| 04 | [PDF](experiments/exp04_rnn_lstm_text_generation/report.pdf) · [Word](experiments/exp04_rnn_lstm_text_generation/report.docx) | [九条续写的统计明细](experiments/exp04_rnn_lstm_text_generation/results/sample_stats.csv) |

## 四个实验一览

| 实验 | 主题 | 配置 | 主要结果 |
|---|---|---|---|
| 一 | PyTorch 基础与梯度下降比较 | 手动 GD 与 autograd+SGD，lr=0.01/0.1/0.5，100 epoch | 两种实现逐 epoch 损失最大偏差 4.8×10⁻⁷；最终 MSE：0.8603 / 0.009582 / 0.009579 |
| 二 | 多元线性回归与逻辑回归 | 回归、分类各：基线、lr=0.1、batch=128，30 epoch | 回归测试 MSE：0.0376 / 0.0383 / 0.0668；分类测试准确率：91.0% / 92.5% / 84.5% |
| 三 | 全连接网络与卷积网络分类 | 鸢尾花 hidden=16/32（100 epoch）；MNIST、CIFAR-10（5 epoch，各 5000 张训练图） | 鸢尾花 90.0% / 90.0%（损失 0.299 / 0.263）；MNIST 94.98%；CIFAR-10 48.01% |
| 四 | RNN 与 LSTM 字符级文本生成 | RNN+seq24、LSTM+seq24、LSTM+seq48，10 epoch | 测试困惑度：1.368 / 1.553 / 3.345；每组给出 3 条生成文本 |

### 实验一 · PyTorch 基础与梯度下降比较

补全 `lab1.py` 的 L1-01～L1-08：张量基础操作（`arange(12).reshape(3,4)`、取第 2 列、`a @ a.T`）、
手动梯度下降（解析梯度 `2·error·x` 与 `2·error`，`torch.no_grad()` 下更新）、autograd + `torch.optim.SGD`。
数据为 x∈[-1,1] 上 200 个点，y = 3x + 2 + 0.1ε。三组学习率中 0.5 在第 11 轮首次低于 0.011，0.1 在第 56 轮达到同一阈值。0.01 在 100 轮内没有达到，最终 MSE 为 0.860344。噪声方差 0.01 仅作参考。
另外用 `compare_lr.py` 汇总三组 `history.csv` 画出学习率对比图 `results/compare_lr.png`。

### 实验二 · 多元线性回归与逻辑回归

补全 `lab2.py` 的 L2-01～L2-08：`RegressionModel` / `LogisticModel`（都是 `Linear(3,1)` 后 `squeeze(1)`）、
手动训练步 `train_step`、回归用 `nn.MSELoss()`、分类用 `nn.BCEWithLogitsLoss()`。
数据：x ~ N(0,1) 三列乘 [1, 5, 0.2]；回归 y = 2x₁ − 0.5x₂ + 4x₃ + 1 + 0.2ε；
分类 y = 1[1.5x₁ − 0.4x₂ + 3x₃ + 0.8ε > 0]；600/200/200 划分，标准化只用训练集统计量。
回归基线的验证 MSE 最低。三组回归在 `coefficients.json` 中记录还原到原始尺度的参数，并复算测试 MSE。分类基线和学习率 0.1 的最终验证准确率同为 90.5%，后者的验证交叉熵更低。

### 实验三 · 全连接网络与卷积网络分类

补全 `lab3.py` 的 L3-01～L3-09：`IrisMLP`（4→hidden→3，ReLU）、`SmallCNN`
（两层 3×3 卷积 padding=1、通道 16/32、2×2 最大池化、`AdaptiveAvgPool2d((4,4))`、`Linear(512,10)`）、
图像预处理 `ToTensor + Normalize(0.5,0.5)`、`nn.CrossEntropyLoss()`。
报告给出 CNN 各层输出尺寸（表 2）、三种数据集的混淆矩阵和代表性错例。图像样例按每个误判方向取测试索引最小的四张。

### 实验四 · RNN 与 LSTM 字符级文本生成

补全 `lab4.py` 的 L4-01～L4-10：等长不重叠输入窗口（目标右移一位）、`CharModel`（Embedding 32 → RNN/LSTM 64 → Linear V）、
逐时间步前向与 `[B,V,T]` 转置、交叉熵 + 梯度裁剪、按温度 0.8 的逐步采样生成。
语料 `corpus.txt` 共 288 行、9744 字符（按 Python 文本模式读取，含换行），词表 118。报告逐组引用每组 3 条生成文本（共 9 条），
按连续 8 字片段的训练语料重合率、相邻重复及语序分析生成质量。两种步长每轮均有 6816 个训练目标字符，24 步与 48 步分别更新 9 次和 5 次。

## 运行方法

环境：Python 3.12、CPU。安装依赖：

```bash
pip install -r requirements.txt
```

以下各组命令从仓库根目录开始执行。训练输出使用空目录，汇总脚本通过 `--results` 读取并写入对应目录。

```bash
# 实验一
cd experiments/exp01_pytorch_gradient_descent
python code/lab1.py --lr 0.01 --out results_run/l1_lr001
python code/lab1.py --lr 0.1  --out results_run/l1_lr01
python code/lab1.py --lr 0.5  --out results_run/l1_lr05
python code/compare_lr.py --results results_run
cd ../..

# 实验二
cd experiments/exp02_linear_logistic_regression
python code/lab2.py --task regression --out results_run/l2_reg_base
python code/lab2.py --task regression --lr 0.1 --out results_run/l2_reg_lr
python code/lab2.py --task regression --batch-size 128 --out results_run/l2_reg_batch
python code/lab2.py --task binary --out results_run/l2_bin_base
python code/lab2.py --task binary --lr 0.1 --out results_run/l2_bin_lr
python code/lab2.py --task binary --batch-size 128 --out results_run/l2_bin_batch
python code/compare.py --results results_run
cd ../..

# 实验三（鸢尾花不需要下载数据；MNIST/CIFAR-10 首次运行加 --download）
cd experiments/exp03_mlp_cnn_classification
python code/lab3.py --dataset iris --epochs 100 --out results_run/l3_iris16
python code/lab3.py --dataset iris --epochs 100 --hidden 32 --out results_run/l3_iris32
python code/lab3.py --dataset mnist --download --out results_run/l3_mnist
python code/lab3.py --dataset cifar10 --download --out results_run/l3_cifar
python code/compare.py --results results_run
python code/examples.py --results results_run --data-root data
cd ../..

# 实验四
cd experiments/exp04_rnn_lstm_text_generation
python code/lab4.py --model rnn --out results_run/l4_rnn24
python code/lab4.py --model lstm --out results_run/l4_lstm24
python code/lab4.py --model lstm --seq-len 48 --out results_run/l4_lstm48
python code/compare.py --results results_run
cd ../..
```

说明：

- `compare.py` / `compare_lr.py` 汇总已有记录，无需训练。实验三的 `examples.py` 另需与正式预测对应的本地测试集。实验四的片段统计按随附的 `code/corpus.txt` 计算。
- `results/` 中是随报告一起提交的**正式运行**结果，可直接查看；重新运行请用新的 `--out` 目录（上面的 `results_run/`）。
- 按课程提交规范，**数据集、虚拟环境、缓存和模型权重（`best.pt`）不纳入本仓库**；
  训练好的模型已在本地用于测试集评估，指标见各 `metrics.json`。

## 环境

| 项目 | 版本 |
|---|---|
| 系统 | Windows，CPU（device=cpu） |
| Python | 3.12.6 |
| PyTorch | 2.15.0+cpu（实验三另用 torchvision 0.29.2） |
| matplotlib | 3.11.1 |
| scikit-learn | 1.9.1（仅实验三加载鸢尾花数据） |

正式训练的随机种子为 42。序列生成另外使用 42、43、44 三个采样种子。结果限于当前数据划分和训练预算。

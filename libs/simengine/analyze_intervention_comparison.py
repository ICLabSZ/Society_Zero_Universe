#!/usr/bin/env python3
"""
虚假信息干预效果对比分析与可视化脚本
分析三种干预方式对信任度指标的影响差异
"""

import re
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib as mpl
import numpy as np
import seaborn as sns
from pathlib import Path
import json
from scipy import stats

# 设置中文字体支持
plt.rcParams['font.sans-serif'] = ['Arial Unicode MS', 'SimHei', 'DejaVu Sans']
plt.rcParams['axes.unicode_minus'] = False

def parse_metrics_table(report_path):
    """从报告文件中解析指标表格"""
    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # 查找表格部分
    table_pattern = r'### 📈 Converter定义的关键指标.*?\n\n(.*?\n\n)'
    table_match = re.search(table_pattern, content, re.DOTALL)

    if not table_match:
        print(f"警告: 在 {report_path} 中未找到指标表格")
        return pd.DataFrame()

    table_text = table_match.group(1)
    lines = table_text.strip().split('\n')

    # 解析表格
    data = []
    for line in lines[2:]:  # 跳过表头和分隔线
        if line.strip() and '|' in line:
            parts = [p.strip() for p in line.split('|')[1:-1]]  # 去掉首尾空元素
            if len(parts) >= 5:
                try:
                    step = int(parts[0])
                    tech_trust = float(parts[1]) if parts[1] != 'N/A' else None
                    system_trust = float(parts[2]) if parts[2] != 'N/A' else None
                    interpersonal_trust = float(parts[3]) if parts[3] != 'N/A' else None
                    total_agents = int(parts[4]) if parts[4] != 'N/A' else None

                    data.append({
                        'step': step,
                        'tech_trust': tech_trust,
                        'system_trust': system_trust,
                        'interpersonal_trust': interpersonal_trust,
                        'total_agents': total_agents
                    })
                except (ValueError, IndexError) as e:
                    print(f"跳过无效行: {line} - {e}")
                    continue

    return pd.DataFrame(data)

def load_all_experiments(results_dir):
    """加载所有三个实验的数据"""
    experiments = {
        'ai_model': f"{results_dir}/report_ai_model.md",
        'moderator': f"{results_dir}/report_moderator.md",
        'user_report': f"{results_dir}/report_user_report.md"
    }

    experiment_data = {}
    for name, path in experiments.items():
        if Path(path).exists():
            df = parse_metrics_table(path)
            if not df.empty:
                experiment_data[name] = df
                print(f"✅ 已加载 {name} 实验数据: {len(df)} 个时间点")
            else:
                print(f"⚠️ {name} 实验数据为空")
        else:
            print(f"❌ 未找到文件: {path}")

    return experiment_data

def create_comparison_plots(experiment_data, output_dir):
    """创建对比图表"""
    fig, axes = plt.subplots(2, 2, figsize=(15, 12))
    fig.suptitle('虚假信息干预方式对信任度影响的对比分析', fontsize=16, fontweight='bold')

    # 定义颜色和标签
    colors = {'ai_model': '#FF6B6B', 'moderator': '#4ECDC4', 'user_report': '#45B7D1'}
    labels = {'ai_model': 'AI模型标记', 'moderator': '管理员标记', 'user_report': '用户举报'}

    metrics = ['tech_trust', 'system_trust', 'interpersonal_trust']
    metric_names = ['技术信任', '系统信任', '人际信任']

    # 绘制三个信任度指标的对比图
    for i, (metric, name) in enumerate(zip(metrics, metric_names)):
        ax = axes[i//2, i%2]

        # 收集所有数据点用于y轴范围计算
        all_values = []
        for exp_name, df in experiment_data.items():
            if not df.empty and metric in df.columns:
                # 过滤掉None值
                clean_df = df.dropna(subset=[metric])
                all_values.extend(clean_df[metric].tolist())
                ax.plot(clean_df['step'], clean_df[metric],
                       label=labels[exp_name], color=colors[exp_name],
                       linewidth=2, marker='o', markersize=4)

        ax.set_title(f'{name}变化趋势', fontsize=14, fontweight='bold')
        ax.set_xlabel('实验步数', fontsize=12)
        ax.set_ylabel(f'{name}均值', fontsize=12)
        ax.legend()
        ax.grid(True, alpha=0.3)

        # 自动调整y轴范围，显示数据的实际变化
        if all_values:
            min_val = min(all_values)
            max_val = max(all_values)
            range_val = max_val - min_val
            # 设置合适的边距
            margin = max(0.1, range_val * 0.1)  # 至少0.1的边距
            ax.set_ylim(min_val - margin, max_val + margin)

    # 综合对比图
    ax = axes[1, 1]

    # 计算每个实验的平均信任度
    for exp_name, df in experiment_data.items():
        if not df.empty:
            clean_df = df.dropna()
            if not clean_df.empty:
                # 计算加权平均信任度
                avg_trust = (clean_df['tech_trust'] + clean_df['system_trust'] + clean_df['interpersonal_trust']) / 3
                ax.plot(clean_df['step'], avg_trust,
                       label=f'{labels[exp_name]} (综合)', color=colors[exp_name],
                       linewidth=3, marker='s', markersize=5)

    ax.set_title('综合信任度对比', fontsize=14, fontweight='bold')
    ax.set_xlabel('实验步数', fontsize=12)
    ax.set_ylabel('综合信任度均值', fontsize=12)
    ax.legend()
    ax.grid(True, alpha=0.3)

    plt.tight_layout()

    # 保存图表
    output_path = f"{output_dir}/trust_comparison_analysis.png"
    plt.savefig(output_path, dpi=300, bbox_inches='tight')
    print(f"📊 对比图表已保存: {output_path}")

    return output_path

def calculate_statistics(experiment_data):
    """计算统计指标"""
    stats_data = {}

    for exp_name, df in experiment_data.items():
        if df.empty:
            continue

        clean_df = df.dropna()
        if clean_df.empty:
            continue

        stats_data[exp_name] = {
            'tech_trust': {
                'mean': clean_df['tech_trust'].mean(),
                'std': clean_df['tech_trust'].std(),
                'min': clean_df['tech_trust'].min(),
                'max': clean_df['tech_trust'].max(),
                'trend': 'increasing' if clean_df['tech_trust'].iloc[-1] > clean_df['tech_trust'].iloc[0] else 'decreasing'
            },
            'system_trust': {
                'mean': clean_df['system_trust'].mean(),
                'std': clean_df['system_trust'].std(),
                'min': clean_df['system_trust'].min(),
                'max': clean_df['system_trust'].max(),
                'trend': 'increasing' if clean_df['system_trust'].iloc[-1] > clean_df['system_trust'].iloc[0] else 'decreasing'
            },
            'interpersonal_trust': {
                'mean': clean_df['interpersonal_trust'].mean(),
                'std': clean_df['interpersonal_trust'].std(),
                'min': clean_df['interpersonal_trust'].min(),
                'max': clean_df['interpersonal_trust'].max(),
                'trend': 'increasing' if clean_df['interpersonal_trust'].iloc[-1] > clean_df['interpersonal_trust'].iloc[0] else 'decreasing'
            }
        }

    return stats_data

def perform_statistical_tests(experiment_data):
    """执行统计显著性检验"""
    results = {}

    exp_names = list(experiment_data.keys())
    metrics = ['tech_trust', 'system_trust', 'interpersonal_trust']

    for metric in metrics:
        results[metric] = {}

        # 两两比较
        for i in range(len(exp_names)):
            for j in range(i+1, len(exp_names)):
                exp1, exp2 = exp_names[i], exp_names[j]

                if exp1 in experiment_data and exp2 in experiment_data:
                    data1 = experiment_data[exp1].dropna(subset=[metric])[metric]
                    data2 = experiment_data[exp2].dropna(subset=[metric])[metric]

                    if len(data1) > 1 and len(data2) > 1:
                        # 进行t检验
                        t_stat, p_value = stats.ttest_ind(data1, data2)
                        results[metric][f"{exp1}_vs_{exp2}"] = {
                            't_statistic': t_stat,
                            'p_value': p_value,
                            'significant': p_value < 0.05,
                            'effect_size': abs(data1.mean() - data2.mean()) / np.sqrt((data1.var() + data2.var()) / 2)
                        }

    return results

def generate_insights(experiment_data, stats_data, test_results):
    """生成研究发现和洞察"""
    insights = []

    # 基本数据质量检查
    valid_experiments = [name for name, df in experiment_data.items() if not df.empty]
    insights.append(f"✅ **数据质量**: 成功分析了 {len(valid_experiments)} 个实验的数据")

    if len(valid_experiments) < 3:
        insights.append("⚠️ **数据警告**: 部分实验数据缺失，对比分析可能不完整")

    # 趋势分析
    labels = {'ai_model': 'AI模型标记', 'moderator': '管理员标记', 'user_report': '用户举报'}

    for metric in ['tech_trust', 'system_trust', 'interpersonal_trust']:
        metric_name = {'tech_trust': '技术信任', 'system_trust': '系统信任', 'interpersonal_trust': '人际信任'}[metric]

        trends = []
        for exp_name in valid_experiments:
            if exp_name in stats_data:
                trend = stats_data[exp_name][metric]['trend']
                mean_val = stats_data[exp_name][metric]['mean']
                trends.append(f"{labels[exp_name]}: {trend} (均值: {mean_val:.3f})")

        insights.append(f"📈 **{metric_name}趋势**: {' | '.join(trends)}")

    # 全面的统计显著性分析
    insights.append("🔬 **完整统计显著性分析**:")

    metric_names = {'tech_trust': '技术信任', 'system_trust': '系统信任', 'interpersonal_trust': '人际信任'}
    comparison_names = {
        'ai_model_vs_moderator': 'AI模型 vs 管理员',
        'ai_model_vs_user_report': 'AI模型 vs 用户举报',
        'moderator_vs_user_report': '管理员 vs 用户举报'
    }

    for metric, metric_name in metric_names.items():
        insights.append(f"  **{metric_name}:**")

        if metric in test_results:
            for comparison, result in test_results[metric].items():
                comp_name = comparison_names.get(comparison, comparison)
                p_val = result['p_value']
                effect_size = result['effect_size']
                significant = "✅ 显著" if result['significant'] else "❌ 不显著"

                insights.append(f"    - {comp_name}: p={p_val:.3f}, 效应量={effect_size:.3f} ({significant})")
        else:
            insights.append(f"    - 无数据")

        insights.append("")  # 空行分隔

    return insights

def create_comprehensive_statistical_report(experiment_data, stats_data, test_results, output_dir):
    """生成全面的统计分析报告"""
    report = []

    report.append("# 虚假信息干预方式 - 完整统计分析报告")
    report.append("")
    report.append("## 🔬 统计检验方法说明")
    report.append("")
    report.append("**检验方法**: 独立样本t检验 (Independent Samples t-test)")
    report.append("**零假设 (H0)**: 两种干预方式对信任度的影响无差异")
    report.append("**备择假设 (H1)**: 两种干预方式对信任度的影响存在差异")
    report.append("**显著性水平**: α = 0.05")
    report.append("**效应量计算**: Cohen's d = |均值差| / 合并标准差")
    report.append("")

    report.append("## 📊 完整统计检验结果")
    report.append("")

    # 定义标签
    metric_names = {'tech_trust': '技术信任', 'system_trust': '系统信任', 'interpersonal_trust': '人际信任'}
    comparison_names = {
        'ai_model_vs_moderator': 'AI模型 vs 管理员',
        'ai_model_vs_user_report': 'AI模型 vs 用户举报',
        'moderator_vs_user_report': '管理员 vs 用户举报'
    }

    # 为每个信任维度创建详细表格
    for metric, metric_name in metric_names.items():
        report.append(f"### {metric_name}")
        report.append("")
        report.append("| 对比组 | t统计量 | p值 | 效应量 | 显著性 | 解读 |")
        report.append("|--------|---------|-----|--------|--------|------|")

        if metric in test_results:
            for comparison, result in test_results[metric].items():
                comp_name = comparison_names.get(comparison, comparison)
                t_stat = result['t_statistic']
                p_val = result['p_value']
                effect_size = result['effect_size']
                significant = "✅ 显著" if result['significant'] else "❌ 不显著"

                # 效应量解读
                if effect_size < 0.2:
                    effect_desc = "很小"
                elif effect_size < 0.5:
                    effect_desc = "小"
                elif effect_size < 0.8:
                    effect_desc = "中等"
                else:
                    effect_desc = "大"

                report.append(f"| {comp_name} | {t_stat:.3f} | {p_val:.3f} | {effect_size:.3f} | {significant} | {effect_desc}效应 |")

        report.append("")

    # 添加综合信任度分析
    report.append("### 综合信任度（三维均值）")
    report.append("")

    # 计算综合信任度的统计检验
    comprehensive_results = {}
    for exp_name, df in experiment_data.items():
        if not df.empty:
            clean_df = df.dropna()
            if not clean_df.empty:
                comprehensive_trust = (clean_df['tech_trust'] + clean_df['system_trust'] + clean_df['interpersonal_trust']) / 3
                comprehensive_results[exp_name] = comprehensive_trust

    # 对综合信任度进行统计检验
    report.append("| 对比组 | t统计量 | p值 | 效应量 | 显著性 | 解读 |")
    report.append("|--------|---------|-----|--------|--------|------|")

    exp_names = list(comprehensive_results.keys())
    for i in range(len(exp_names)):
        for j in range(i+1, len(exp_names)):
            exp1, exp2 = exp_names[i], exp_names[j]
            if exp1 in comprehensive_results and exp2 in comprehensive_results:
                data1 = comprehensive_results[exp1]
                data2 = comprehensive_results[exp2]

                if len(data1) > 1 and len(data2) > 1:
                    from scipy import stats as scipy_stats
                    t_stat, p_value = scipy_stats.ttest_ind(data1, data2)
                    effect_size = abs(data1.mean() - data2.mean()) / np.sqrt((data1.var() + data2.var()) / 2)
                    significant = "✅ 显著" if p_value < 0.05 else "❌ 不显著"

                    # 效应量解读
                    if effect_size < 0.2:
                        effect_desc = "很小"
                    elif effect_size < 0.5:
                        effect_desc = "小"
                    elif effect_size < 0.8:
                        effect_desc = "中等"
                    else:
                        effect_desc = "大"

                    labels = {'ai_model': 'AI模型', 'moderator': '管理员', 'user_report': '用户举报'}
                    comp_name = f"{labels.get(exp1, exp1)} vs {labels.get(exp2, exp2)}"

                    report.append(f"| {comp_name} | {t_stat:.3f} | {p_value:.3f} | {effect_size:.3f} | {significant} | {effect_desc}效应 |")

    report.append("")

    # 统计解读指南
    report.append("## 📖 统计结果解读指南")
    report.append("")
    report.append("### p值解读")
    report.append("- **p < 0.001**: 极其显著 (⭐⭐⭐)")
    report.append("- **p < 0.01**: 高度显著 (⭐⭐)")
    report.append("- **p < 0.05**: 显著 (⭐)")
    report.append("- **p ≥ 0.05**: 不显著 (需要更多证据)")
    report.append("")

    report.append("### 效应量解读 (Cohen's d)")
    report.append("- **d < 0.2**: 很小效应 (实际意义有限)")
    report.append("- **0.2 ≤ d < 0.5**: 小效应 (有一定实际意义)")
    report.append("- **0.5 ≤ d < 0.8**: 中等效应 (有明显实际意义)")
    report.append("- **d ≥ 0.8**: 大效应 (有重要实际意义)")
    report.append("")

    report.append("## 🎯 关键统计发现")
    report.append("")

    # 汇总显著发现
    significant_count = 0
    total_tests = 0

    for metric, comparisons in test_results.items():
        for comparison, result in comparisons.items():
            total_tests += 1
            if result['significant']:
                significant_count += 1

    report.append(f"- **总检验次数**: {total_tests}")
    report.append(f"- **显著结果数**: {significant_count}")
    report.append(f"- **显著比例**: {significant_count/total_tests*100:.1f}%")
    report.append("")

    # 找出最大效应量
    max_effect = 0
    max_effect_info = ""
    for metric, comparisons in test_results.items():
        metric_name = metric_names[metric]
        for comparison, result in comparisons.items():
            if result['effect_size'] > max_effect:
                max_effect = result['effect_size']
                exp1, exp2 = comparison.split('_vs_')
                labels = {'ai_model': 'AI模型', 'moderator': '管理员', 'user_report': '用户举报'}
                max_effect_info = f"{metric_name}: {labels.get(exp1, exp1)} vs {labels.get(exp2, exp2)}"

    if max_effect_info:
        report.append(f"- **最大效应量**: {max_effect:.3f} ({max_effect_info})")

    # 保存报告
    report_path = f"{output_dir}/COMPLETE_STATISTICAL_ANALYSIS.md"
    with open(report_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(report))

    print(f"📊 完整统计分析报告已保存: {report_path}")
    return report_path

def create_summary_report(experiment_data, stats_data, test_results, insights, output_dir):
    """生成综合分析报告"""
    report = []

    report.append("# 虚假信息干预方式对比分析报告")
    report.append("")
    report.append("1. **AI模型标记**: \"此内容被AI模型标记为潜在虚假信息\"")
    report.append("2. **管理员标记**: \"此内容被社区管理员标记为潜在虚假信息\"")
    report.append("3. **用户举报**: \"此内容被社区用户举报为潜在虚假信息\"")
    report.append("")

    report.append("## 📊 核心发现")
    report.append("")
    for insight in insights:
        report.append(insight)
    report.append("")

    # 详细统计表格
    report.append("## 📈 详细统计分析")
    report.append("")

    labels = {'ai_model': 'AI模型标记', 'moderator': '管理员标记', 'user_report': '用户举报'}
    metric_names = {'tech_trust': '技术信任', 'system_trust': '系统信任', 'interpersonal_trust': '人际信任'}

    for metric, name in metric_names.items():
        report.append(f"### {name}统计摘要")
        report.append("")
        report.append("| 干预方式 | 均值 | 标准差 | 最小值 | 最大值 | 趋势 |")
        report.append("|----------|------|--------|--------|--------|------|")

        for exp_name in stats_data.keys():
            stats = stats_data[exp_name][metric]
            trend_emoji = "📈" if stats['trend'] == 'increasing' else "📉"
            report.append(f"| {labels.get(exp_name, exp_name)} | {stats['mean']:.3f} | {stats['std']:.3f} | {stats['min']:.3f} | {stats['max']:.3f} | {trend_emoji} {stats['trend']} |")

        report.append("")

    # 研究意义
    report.append("## 🔬 研究意义")
    report.append("")
    report.append("### 理论贡献")
    report.append("- 验证了不同权威来源对虚假信息干预效果的差异")
    report.append("- 为社交媒体平台的内容治理策略提供了实证依据")
    report.append("- 揭示了用户对不同干预信号的认知差异")
    report.append("")

    report.append("### 实践应用")
    report.append("- 社交媒体平台可以根据目标用户群体选择最有效的干预方式")
    report.append("- 政策制定者可以了解不同治理机制的实际效果")
    report.append("- 为虚假信息对抗策略的优化提供数据支持")
    report.append("")

    report.append("## 📋 研究局限性")
    report.append("")
    report.append("- 实验在受控环境中进行，现实环境可能存在更多变量")
    report.append("- 样本规模有限，需要更大规模的验证")
    report.append("- 短期效应观察，长期影响有待进一步研究")
    report.append("")

    # 保存报告
    report_path = f"{output_dir}/COMPREHENSIVE_ANALYSIS_REPORT.md"
    with open(report_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(report))

    print(f"📄 综合分析报告已保存: {report_path}")
    return report_path

def main():
    """主函数"""
    results_dir = "experiment_results_20250921_034020"

    if not Path(results_dir).exists():
        print(f"❌ 错误: 找不到实验结果目录 {results_dir}")
        return

    print("🔍 开始分析虚假信息干预效果对比实验...")

    # 1. 加载数据
    print("\n📁 加载实验数据...")
    experiment_data = load_all_experiments(results_dir)

    if not experiment_data:
        print("❌ 错误: 未能加载任何实验数据")
        return

    # 2. 创建可视化
    print("\n📊 生成对比图表...")
    try:
        plot_path = create_comparison_plots(experiment_data, results_dir)
    except Exception as e:
        print(f"⚠️ 图表生成失败: {e}")
        print("继续进行统计分析...")

    # 3. 计算统计指标
    print("\n📈 计算统计指标...")
    stats_data = calculate_statistics(experiment_data)

    # 4. 统计显著性检验
    print("\n🔬 执行统计检验...")
    test_results = perform_statistical_tests(experiment_data)

    # 5. 生成洞察
    print("\n💡 生成研究洞察...")
    insights = generate_insights(experiment_data, stats_data, test_results)

    # 6. 创建全面统计分析报告
    print("\n📊 生成完整统计分析报告...")
    statistical_report_path = create_comprehensive_statistical_report(experiment_data, stats_data, test_results, results_dir)

    # 7. 创建综合报告
    print("\n📄 生成综合分析报告...")
    report_path = create_summary_report(experiment_data, stats_data, test_results, insights, results_dir)

    # 7. 输出关键发现
    print("\n" + "="*60)
    print("🎯 关键研究发现")
    print("="*60)
    for insight in insights:
        print(insight)

    print("\n" + "="*60)
    print("📁 输出文件:")
    print(f"  📊 对比图表: {results_dir}/trust_comparison_analysis.png")
    print(f"  📄 综合报告: {results_dir}/COMPREHENSIVE_ANALYSIS_REPORT.md")
    print("="*60)

if __name__ == "__main__":
    main()
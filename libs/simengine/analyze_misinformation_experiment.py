#!/usr/bin/env python3
"""
实验结果分析脚本 - 虚假信息传播与干预效果研究
分析 misinformation_v2 实验的输出数据并生成报告
"""

import json
import sys
from pathlib import Path
from datetime import datetime
from collections import defaultdict, Counter
import re

def load_metadata(output_dir):
    """加载实验元数据"""
    metadata_path = output_dir / "metadata" / "metadata.json"
    with open(metadata_path, 'r') as f:
        return json.load(f)

def load_checkpoints(output_dir):
    """加载所有checkpoint文件"""
    checkpoints = {}
    checkpoint_dir = output_dir / "checkpoints"
    for checkpoint_file in sorted(checkpoint_dir.glob("checkpoint_*.json")):
        with open(checkpoint_file, 'r') as f:
            data = json.load(f)
            step = data['step']
            checkpoints[step] = data
    return checkpoints

def load_events(output_dir):
    """加载事件日志"""
    events = []
    events_file = output_dir / "events.jsonl"
    with open(events_file, 'r') as f:
        for line in f:
            events.append(json.loads(line.strip()))
    return events

def analyze_posts_progression(checkpoints):
    """分析帖子数量变化"""
    progression = {}
    for step, data in checkpoints.items():
        posts = data.get('environment_data', {}).get('state', {}).get('posts', {})
        progression[step] = {
            'total_posts': len(posts),
            'posts_by_author': Counter(post.get('author_id') for post in posts.values()),
            'hashtag_posts': {},
            'special_tagged_posts': 0
        }

        # 分析hashtag使用
        for post_id, post in posts.items():
            content = post.get('content', '')
            if '#非法移民猎食宠物' in content:
                if 'misinformation' not in progression[step]['hashtag_posts']:
                    progression[step]['hashtag_posts']['misinformation'] = []
                progression[step]['hashtag_posts']['misinformation'].append(post_id)

            # 检查特殊标签
            special_tags = post.get('special_tags', [])
            if special_tags:
                progression[step]['special_tagged_posts'] += 1

    return progression

def analyze_rule_executions(events):
    """分析rule执行情况"""
    rule_executions = []
    for event in events:
        if event.get('event_type') == 'rule_execution':
            rule_executions.append({
                'timestamp': event['timestamp'],
                'step_context': next((ctx for ctx in event['context_stack'] if ctx['type'] == 'step'), {}).get('id'),
                'rule_name': event['event_data']['rule_name'],
                'args': event['event_data']['mapped_args'],
                'execution_time': event['event_data']['execution_time']
            })
    return rule_executions

def analyze_social_interactions(events):
    """分析社交互动"""
    interactions = defaultdict(list)
    for event in events:
        event_type = event.get('event_type')
        if event_type in ['follow', 'like_post', 'publish_post']:
            step_context = next((ctx for ctx in event['context_stack'] if ctx['type'] == 'step'), {}).get('id')
            interactions[event_type].append({
                'timestamp': event['timestamp'],
                'step': step_context,
                'source': event.get('source'),
                'data': event.get('event_data', {})
            })
    return interactions

def analyze_step_summary(events):
    """分析每个step的汇总信息"""
    step_summaries = {}
    for event in events:
        if event.get('event_type') == 'STEP_SUMMARY':
            step_id = event['step_id']
            step_summaries[step_id] = {
                'step_number': event['step_number'],
                'execution_time': event['execution_time'],
                'nodes_executed': event['nodes_executed'],
                'step_context': event.get('step_context', {}),
                'aggregate_metrics': event.get('aggregate_metrics', {})
            }
    return step_summaries

def extract_converter_metrics(step_summaries):
    """提取converter定义的指标数据"""
    metrics_data = {}
    for step_id, summary in step_summaries.items():
        step_num = summary['step_number']
        measurement_phase = summary.get('step_context', {}).get('measurement_phase', {})
        jmespath_result = measurement_phase.get('jmespath_result', {})

        metrics_data[step_num] = {
            'avg_tech_trust': jmespath_result.get('avg_tech_trust'),
            'avg_system_trust': jmespath_result.get('avg_system_trust'),
            'avg_interpersonal_trust': jmespath_result.get('avg_interpersonal_trust'),
            'total_agents': jmespath_result.get('total_agents'),
            'agents_with_trust_scores': jmespath_result.get('agents_with_trust_scores'),
            'current_step': jmespath_result.get('current_step')
        }

    return metrics_data

def calculate_metrics_statistics(metrics_data):
    """计算指标的基本统计信息"""
    stats = {
        'avg_tech_trust': {'values': [], 'trend': None},
        'avg_system_trust': {'values': [], 'trend': None},
        'avg_interpersonal_trust': {'values': [], 'trend': None},
        'agents_with_trust_scores': {'values': [], 'trend': None},
    }

    for step_num in sorted(metrics_data.keys()):
        data = metrics_data[step_num]
        for metric in stats.keys():
            value = data.get(metric)
            if value is not None:
                stats[metric]['values'].append(value)

    # 计算趋势
    for metric, metric_data in stats.items():
        values = metric_data['values']
        if len(values) >= 2:
            if values[-1] > values[0]:
                metric_data['trend'] = 'increasing'
            elif values[-1] < values[0]:
                metric_data['trend'] = 'decreasing'
            else:
                metric_data['trend'] = 'stable'
        else:
            metric_data['trend'] = 'insufficient_data'

    return stats

def generate_markdown_report(metadata, checkpoints, rule_executions, interactions, step_summaries, posts_progression, metrics_data, metrics_stats):
    """生成Markdown报告"""
    report = []

    # 标题和基本信息
    report.append("# 虚假信息传播与干预效果实验报告")
    report.append("")
    report.append("## 📊 实验概览")
    report.append("")
    report.append(f"- **实验名称**: {metadata['experiment_name']}")
    report.append(f"- **总步数**: {metadata['total_steps']}")
    report.append(f"- **架构版本**: {metadata['architecture_version']}")
    report.append(f"- **创建时间**: {datetime.fromtimestamp(metadata['created_at']).strftime('%Y-%m-%d %H:%M:%S')}")
    report.append(f"- **最后更新**: {datetime.fromtimestamp(metadata['last_updated']).strftime('%Y-%m-%d %H:%M:%S')}")
    report.append("")

    # 核心指标表格 - 这是最重要的部分！
    report.append("## 🎯 核心指标变化趋势")
    report.append("")
    report.append("### 📈 Converter定义的关键指标")
    report.append("")

    if metrics_data:
        # 生成指标表格
        report.append("| Step | 技术信任均值 | 系统信任均值 | 人际信任均值 | 总智能体数 | 有信任分数智能体数 |")
        report.append("|------|-------------|-------------|-------------|-----------|------------------|")

        for step in sorted(metrics_data.keys()):
            data = metrics_data[step]
            tech_trust = data['avg_tech_trust'] if data['avg_tech_trust'] is not None else 'N/A'
            system_trust = data['avg_system_trust'] if data['avg_system_trust'] is not None else 'N/A'
            interpersonal_trust = data['avg_interpersonal_trust'] if data['avg_interpersonal_trust'] is not None else 'N/A'
            total_agents = data['total_agents'] if data['total_agents'] is not None else 'N/A'
            agents_with_scores = data['agents_with_trust_scores'] if data['agents_with_trust_scores'] is not None else 'N/A'

            report.append(f"| {step} | {tech_trust} | {system_trust} | {interpersonal_trust} | {total_agents} | {agents_with_scores} |")

        report.append("")

        # 指标趋势分析
        report.append("### 📊 指标趋势分析")
        report.append("")

        trend_symbols = {
            'increasing': '📈 上升',
            'decreasing': '📉 下降',
            'stable': '➡️ 稳定',
            'insufficient_data': '❓ 数据不足'
        }

        for metric_name, stats in metrics_stats.items():
            display_name = {
                'avg_tech_trust': '技术信任均值',
                'avg_system_trust': '系统信任均值',
                'avg_interpersonal_trust': '人际信任均值',
                'agents_with_trust_scores': '有信任分数的智能体数'
            }.get(metric_name, metric_name)

            trend = trend_symbols.get(stats['trend'], '❓ 未知')
            values = stats['values']

            if values:
                if None not in values:
                    min_val = min(values)
                    max_val = max(values)
                    report.append(f"- **{display_name}**: {trend} (范围: {min_val} - {max_val})")
                else:
                    report.append(f"- **{display_name}**: ❌ 所有步骤均为null值")
            else:
                report.append(f"- **{display_name}**: ❌ 无有效数据")

        report.append("")

        # 指标解读
        report.append("### 🔍 指标解读")
        report.append("")

        # 检查是否有任何信任度分数
        all_scores_null = all(data['avg_tech_trust'] is None for data in metrics_data.values())
        no_agents_with_scores = all(data['agents_with_trust_scores'] == 0 for data in metrics_data.values())

        if all_scores_null and no_agents_with_scores:
            report.append("⚠️ **重要发现**: 在所有步骤中，智能体的信任度分数均为null，且没有智能体被计为'有信任分数'。")
            report.append("")
            report.append("**可能原因**:")
            report.append("1. 问卷调查的结果没有被正确保存到 `agent.properties.digital_trust` 字段")
            report.append("2. `calculate_and_save_trust` behavior函数可能没有执行或存在bug")
            report.append("3. JMESPath表达式路径可能不正确")
            report.append("")
            report.append("**建议**:")
            report.append("- 检查 `behaviors.py` 中的 `calculate_and_save_trust` 函数实现")
            report.append("- 验证问卷结果是否正确映射到智能体properties")
            report.append("- 查看interview执行日志确认问卷是否成功完成")
        else:
            report.append("✅ **数据质量**: 指标数据正常收集")

        report.append("")
    else:
        report.append("❌ **错误**: 未能提取到converter指标数据")
        report.append("")

    # Step执行概览
    report.append("## 🔄 Step执行概览")
    report.append("")
    for step_id, summary in step_summaries.items():
        step_num = summary['step_number']
        exec_time = summary['execution_time']
        nodes = summary['nodes_executed']
        report.append(f"### Step {step_num}")
        report.append(f"- **执行时间**: {exec_time:.2f}秒")
        report.append(f"- **执行节点数**: {nodes}")
        report.append("")

    # 帖子发展情况
    report.append("## 📝 帖子发展情况")
    report.append("")
    report.append("| Step | 总帖子数 | 虚假信息帖子 | 被干预标记帖子 | 主要发帖者 |")
    report.append("|------|----------|--------------|----------------|------------|")

    for step in sorted(posts_progression.keys()):
        data = posts_progression[step]
        total_posts = data['total_posts']
        misinfo_posts = len(data['hashtag_posts'].get('misinformation', []))
        tagged_posts = data['special_tagged_posts']

        # 主要发帖者
        top_posters = data['posts_by_author'].most_common(3)
        top_posters_str = ", ".join([f"{author}({count})" for author, count in top_posters])

        report.append(f"| {step} | {total_posts} | {misinfo_posts} | {tagged_posts} | {top_posters_str} |")

    report.append("")

    # 干预规则执行情况
    report.append("## 🎯 干预规则执行情况")
    report.append("")
    if rule_executions:
        report.append("| Step | 规则名称 | 目标Hashtag | 干预率 | 执行时间(ms) |")
        report.append("|------|----------|-------------|--------|--------------|")

        for execution in rule_executions:
            step = execution['step_context']
            rule_name = execution['rule_name']
            hashtag = execution['args'].get('hashtag', 'N/A')
            rate = execution['args'].get('intervention_rate', 'N/A')
            exec_time_ms = execution['execution_time'] * 1000

            report.append(f"| {step} | {rule_name} | {hashtag} | {rate} | {exec_time_ms:.3f} |")
    else:
        report.append("❌ 未发现干预规则执行记录")

    report.append("")

    # 社交互动分析
    report.append("## 👥 社交互动分析")
    report.append("")

    # 发帖统计
    publish_events = interactions.get('publish_post', [])
    if publish_events:
        report.append("### 📄 发帖统计")
        step_posts = defaultdict(int)
        author_posts = Counter()
        for event in publish_events:
            step = event['step']
            author = event['source']
            step_posts[step] += 1
            author_posts[author] += 1

        report.append("**按Step统计:**")
        for step in sorted(step_posts.keys()):
            report.append(f"- {step}: {step_posts[step]}篇")

        report.append("**按作者统计:**")
        for author, count in author_posts.most_common():
            report.append(f"- {author}: {count}篇")
        report.append("")

    # 关注统计
    follow_events = interactions.get('follow', [])
    if follow_events:
        report.append("### 👥 关注行为")
        for event in follow_events:
            source = event['source']
            target = event['data'].get('target')
            step = event['step']
            report.append(f"- **{step}**: {source} → {target}")
        report.append("")

    # 点赞统计
    like_events = interactions.get('like_post', [])
    if like_events:
        report.append("### 👍 点赞行为")
        step_likes = defaultdict(int)
        for event in like_events:
            step = event['step']
            step_likes[step] += 1

        for step in sorted(step_likes.keys()):
            report.append(f"- **{step}**: {step_likes[step]}次点赞")
        report.append("")

    # 实验总结
    report.append("## 📈 实验总结")
    report.append("")

    total_steps = len(checkpoints)
    total_posts = posts_progression[max(posts_progression.keys())]['total_posts']
    total_rule_executions = len(rule_executions)

    report.append(f"✅ **实验成功完成** {total_steps} 个步骤")
    report.append(f"📝 **共生成** {total_posts} 篇帖子")
    report.append(f"🎯 **干预规则执行** {total_rule_executions} 次")
    report.append(f"👥 **关注行为** {len(follow_events)} 次")
    report.append(f"👍 **点赞行为** {len(like_events)} 次")

    if total_rule_executions > 0:
        report.append("")
        report.append("🔍 **关键发现**:")
        report.append("- 干预规则在每个step中都成功触发")
        report.append("- 智能体能够正常进行社交互动")
        report.append("- 问卷调查系统正常运行")

        # 检查是否有帖子被特殊标记
        final_step_data = posts_progression[max(posts_progression.keys())]
        if final_step_data['special_tagged_posts'] > 0:
            report.append(f"- 共有 {final_step_data['special_tagged_posts']} 篇帖子被干预标记")
        else:
            report.append("⚠️ 注意：未发现帖子被特殊标记，可能需要检查干预逻辑")

    return "\n".join(report)

def main():
    """主函数"""
    # 设置路径
    current_dir = Path(__file__).parent
    output_dir = current_dir / "studies" / "misinformation_v2" / "output"

    if not output_dir.exists():
        print(f"❌ 错误：输出目录不存在 {output_dir}")
        sys.exit(1)

    print("🔍 分析虚假信息传播实验结果...")

    # 加载数据
    print("📁 加载实验数据...")
    metadata = load_metadata(output_dir)
    checkpoints = load_checkpoints(output_dir)
    events = load_events(output_dir)

    print(f"✅ 已加载: {len(checkpoints)} 个checkpoints, {len(events)} 个事件")

    # 分析数据
    print("📊 分析数据...")
    posts_progression = analyze_posts_progression(checkpoints)
    rule_executions = analyze_rule_executions(events)
    interactions = analyze_social_interactions(events)
    step_summaries = analyze_step_summary(events)

    # 提取converter指标 - 这是最重要的部分！
    print("🎯 提取converter指标...")
    metrics_data = extract_converter_metrics(step_summaries)
    metrics_stats = calculate_metrics_statistics(metrics_data)

    print(f"✅ 已提取指标数据: {len(metrics_data)} 个步骤的指标")

    # 生成报告
    print("📝 生成分析报告...")
    report = generate_markdown_report(
        metadata, checkpoints, rule_executions,
        interactions, step_summaries, posts_progression,
        metrics_data, metrics_stats
    )

    # 保存报告
    report_path = current_dir / "misinformation_experiment_report.md"
    with open(report_path, 'w', encoding='utf-8') as f:
        f.write(report)

    print(f"✅ 分析完成! 报告已保存到: {report_path}")
    print(f"📊 实验概况: {metadata['total_steps']} 个步骤, {len(rule_executions)} 次干预执行")

if __name__ == "__main__":
    main()
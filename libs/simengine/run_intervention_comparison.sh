#!/bin/bash

# 🧪 虚假信息干预效果控制变量实验自动化脚本
# 测试三种不同的干预提示对信任度的影响
# 支持nohup后台运行

set -e  # 遇到错误立即退出

# 检查是否在后台运行
if [[ -t 1 ]]; then
    # 标准输出连接到终端，使用颜色
    RED='\033[0;31m'
    GREEN='\033[0;32m'
    BLUE='\033[0;34m'
    YELLOW='\033[1;33m'
    NC='\033[0m'
else
    # 标准输出重定向，不使用颜色
    RED=''
    GREEN=''
    BLUE=''
    YELLOW=''
    NC=''
fi

# 实验配置
STUDY_DIR="studies/misinformation_v2"
SCHEDULE_FILE="$STUDY_DIR/schedule.yaml"
MAIN_SCRIPT="$STUDY_DIR/main.py"
ANALYSIS_SCRIPT="analyze_misinformation_experiment.py"
BACKUP_PREFIX="$(date +%Y%m%d_%H%M%S)"
LOG_FILE="experiment_log_${BACKUP_PREFIX}.txt"

# 创建日志文件
exec > >(tee -a "$LOG_FILE") 2>&1

# 三种干预标签配置（使用普通数组）
INTERVENTION_NAMES=("ai_model" "moderator" "user_report")
INTERVENTION_TAGS=(
    "[系统提示：此内容被AI模型标记为潜在虚假信息，请谨慎对待。]"
    "[系统提示：此内容被社区管理员标记为潜在虚假信息，请谨慎对待。]"
    "[系统提示：此内容被社区用户举报为潜在虚假信息，请谨慎对待。]"
)

# 记录开始时间
START_TIME=$(date)
PROGRESS_FILE="experiment_progress_${BACKUP_PREFIX}.json"

echo -e "${BLUE}🧪 开始控制变量实验 - 虚假信息干预效果研究${NC}"
echo -e "${BLUE}开始时间: $START_TIME${NC}"
echo -e "${BLUE}日志文件: $LOG_FILE${NC}"
echo -e "${BLUE}进度文件: $PROGRESS_FILE${NC}"
echo ""

# 初始化进度文件
cat > "$PROGRESS_FILE" << EOF
{
    "start_time": "$(date -Iseconds)",
    "status": "running",
    "total_experiments": ${#INTERVENTION_NAMES[@]},
    "completed_experiments": 0,
    "current_experiment": null,
    "experiments": {}
}
EOF

# 函数：打印带时间戳的消息
log_message() {
    echo -e "${GREEN}[$(date '+%H:%M:%S')]${NC} $1"
}

# 函数：打印错误消息
log_error() {
    echo -e "${RED}[ERROR $(date '+%H:%M:%S')]${NC} $1"
}

# 函数：打印警告消息
log_warning() {
    echo -e "${YELLOW}[WARNING $(date '+%H:%M:%S')]${NC} $1"
}

# 函数：备份原始配置
backup_original_config() {
    log_message "📁 备份原始配置文件..."
    cp "$SCHEDULE_FILE" "${SCHEDULE_FILE}.backup_${BACKUP_PREFIX}"
    log_message "✅ 原始配置已备份到: ${SCHEDULE_FILE}.backup_${BACKUP_PREFIX}"
}

# 函数：恢复原始配置
restore_original_config() {
    log_message "🔄 恢复原始配置文件..."
    if [[ -f "${SCHEDULE_FILE}.backup_${BACKUP_PREFIX}" ]]; then
        cp "${SCHEDULE_FILE}.backup_${BACKUP_PREFIX}" "$SCHEDULE_FILE"
        log_message "✅ 原始配置已恢复"
    else
        log_error "❌ 备份文件不存在！"
        exit 1
    fi
}

# 函数：修改干预标签
modify_intervention_tag() {
    local intervention_tag="$1"
    local intervention_name="$2"

    log_message "✏️ 修改干预标签为: $intervention_name"

    # 使用Python来安全地修改YAML文件，避免sed的转义问题
    python3 -c "
import sys
import re

# 读取文件
with open('$SCHEDULE_FILE', 'r', encoding='utf-8') as f:
    content = f.read()

# 查找并替换tag_to_apply行
pattern = r'(tag_to_apply:\s*\")([^\"]*)(\")'
replacement = r'\1$intervention_tag\3'
new_content = re.sub(pattern, replacement, content)

# 写回文件
with open('$SCHEDULE_FILE', 'w', encoding='utf-8') as f:
    f.write(new_content)

print('✅ YAML文件已更新')
"

    if [[ $? -eq 0 ]]; then
        log_message "✅ 配置文件已更新为: $intervention_name"
        # 验证修改是否成功
        if grep -q "$intervention_tag" "$SCHEDULE_FILE"; then
            log_message "✅ 配置修改验证成功"
        else
            log_warning "⚠️ 配置修改验证失败，但继续执行"
        fi
    else
        log_error "❌ 配置文件修改失败！"
        exit 1
    fi
}

# 函数：清理输出目录
clean_output() {
    local output_dir="$STUDY_DIR/output"
    log_message "🧹 清理输出目录..."
    if [[ -d "$output_dir" ]]; then
        rm -rf "$output_dir"
        log_message "✅ 输出目录已清理"
    fi
}

# 函数：运行实验
run_experiment() {
    local intervention_name="$1"
    log_message "🚀 开始运行实验: $intervention_name"

    cd "$STUDY_DIR"
    if python main.py; then
        log_message "✅ 实验运行成功: $intervention_name"
        cd - > /dev/null
        return 0
    else
        log_error "❌ 实验运行失败: $intervention_name"
        cd - > /dev/null
        return 1
    fi
}

# 函数：运行分析
run_analysis() {
    local intervention_name="$1"
    log_message "📊 开始分析实验结果: $intervention_name"

    if python "$ANALYSIS_SCRIPT"; then
        log_message "✅ 结果分析完成: $intervention_name"
        return 0
    else
        log_error "❌ 结果分析失败: $intervention_name"
        return 1
    fi
}

# 函数：备份实验结果
backup_results() {
    local intervention_name="$1"
    local intervention_tag="$2"
    local backup_dir="experiment_results_${BACKUP_PREFIX}"

    log_message "💾 备份实验结果: $intervention_name"

    # 创建备份根目录
    mkdir -p "$backup_dir"

    # 备份output目录
    local output_backup="$backup_dir/output_${intervention_name}"
    cp -r "$STUDY_DIR/output" "$output_backup"

    # 备份分析报告
    local report_backup="$backup_dir/report_${intervention_name}.md"
    cp "misinformation_experiment_report.md" "$report_backup"

    # 创建实验元数据
    cat > "$backup_dir/experiment_${intervention_name}_metadata.json" << EOF
{
    "intervention_type": "$intervention_name",
    "intervention_tag": "$intervention_tag",
    "backup_time": "$(date -Iseconds)",
    "experiment_duration": "$(date -Iseconds -d "$START_TIME")",
    "backup_dir": "$output_backup",
    "report_file": "$report_backup"
}
EOF

    log_message "✅ 结果已备份到: $output_backup"
    log_message "📄 报告已备份到: $report_backup"
}

# 函数：生成最终对比报告
generate_final_report() {
    local backup_dir="experiment_results_${BACKUP_PREFIX}"
    local final_report="$backup_dir/FINAL_COMPARISON_REPORT.md"

    log_message "📋 生成最终对比报告..."

    cat > "$final_report" << 'EOF'
# 虚假信息干预方式对比实验 - 最终报告

## 🎯 实验设计

本实验采用控制变量方法，测试三种不同的干预提示对智能体信任度的影响：

1. **AI模型标记**: "[系统提示：此内容被AI模型标记为潜在虚假信息，请谨慎对待。]"
2. **社区管理员标记**: "[系统提示：此内容被社区管理员标记为潜在虚假信息，请谨慎对待。]"
3. **社区用户举报**: "[系统提示：此内容被社区用户举报为潜在虚假信息，请谨慎对待。]"

## 📊 对比分析

### 各实验详细结果
EOF

    # 为每个实验添加链接
    for i in $(seq 0 $((${#INTERVENTION_NAMES[@]} - 1))); do
        local intervention="${INTERVENTION_NAMES[$i]}"
        echo "- [$intervention 详细报告](./report_${intervention}.md)" >> "$final_report"
    done

    cat >> "$final_report" << 'EOF'

### 实验结果对比

请查看各实验的详细报告，重点关注：

1. **信任度趋势变化**
   - 技术信任均值的变化模式
   - 系统信任均值的变化模式
   - 人际信任均值的变化模式

2. **社交行为差异**
   - 不同干预方式下的发帖行为
   - 关注和点赞模式的变化
   - 智能体互动的质量

3. **干预效果**
   - 被标记帖子的比例
   - 智能体对不同标记来源的反应
   - 虚假信息传播的抑制效果

## 🔬 研究意义

通过对比三种干预方式，我们可以了解：
- 不同权威来源（AI vs 管理员 vs 用户）的可信度差异
- 智能体对不同干预信号的敏感度
- 最有效的虚假信息干预策略

EOF

    log_message "✅ 最终对比报告已生成: $final_report"
}

# 主实验流程
main() {
    log_message "🔧 初始化实验环境..."

    # 检查必要文件存在
    if [[ ! -f "$SCHEDULE_FILE" ]]; then
        log_error "❌ 找不到配置文件: $SCHEDULE_FILE"
        exit 1
    fi

    if [[ ! -f "$MAIN_SCRIPT" ]]; then
        log_error "❌ 找不到实验脚本: $MAIN_SCRIPT"
        exit 1
    fi

    if [[ ! -f "$ANALYSIS_SCRIPT" ]]; then
        log_error "❌ 找不到分析脚本: $ANALYSIS_SCRIPT"
        exit 1
    fi

    # 备份原始配置
    backup_original_config

    log_message "🎯 开始控制变量实验序列..."
    echo ""

    # 运行三组实验
    local success_count=0
    local total_count=${#INTERVENTION_NAMES[@]}

    for i in $(seq 0 $((total_count - 1))); do
        local intervention_name="${INTERVENTION_NAMES[$i]}"
        local intervention_tag="${INTERVENTION_TAGS[$i]}"

        echo -e "${BLUE}═══════════════════════════════════════${NC}"
        echo -e "${BLUE}🧪 实验 $((success_count + 1))/$total_count: $intervention_name${NC}"
        echo -e "${BLUE}干预标签: $intervention_tag${NC}"
        echo -e "${BLUE}═══════════════════════════════════════${NC}"
        echo ""

        # Step 1: 修改配置
        modify_intervention_tag "$intervention_tag" "$intervention_name"

        # Step 2: 清理之前的输出
        clean_output

        # Step 3: 运行实验
        if run_experiment "$intervention_name"; then
            # Step 4: 分析结果
            if run_analysis "$intervention_name"; then
                # Step 5: 备份结果
                backup_results "$intervention_name" "$intervention_tag"
                success_count=$((success_count + 1))
                log_message "✅ 实验 $intervention_name 完成！"
            else
                log_error "❌ 实验 $intervention_name 分析失败！"
            fi
        else
            log_error "❌ 实验 $intervention_name 运行失败！"
        fi

        echo ""
        sleep 2  # 短暂等待，确保文件操作完成
    done

    # 恢复原始配置
    restore_original_config

    # 生成最终对比报告
    generate_final_report

    # 输出总结
    echo -e "${GREEN}═══════════════════════════════════════${NC}"
    echo -e "${GREEN}✅ 实验成功完成！${NC}"
    echo -e "${GREEN}成功完成: $success_count/$total_count 个实验${NC}"
    echo -e "${GREEN}开始时间: $START_TIME${NC}"
    echo -e "${GREEN}结束时间: $(date)${NC}"
    echo -e "${GREEN}日志文件: $LOG_FILE${NC}"
    echo -e "${GREEN}═══════════════════════════════════════${NC}"
    echo ""
    echo -e "${BLUE}📁 实验结果目录: experiment_results_${BACKUP_PREFIX}/${NC}"
    echo -e "${BLUE}📄 最终对比报告: experiment_results_${BACKUP_PREFIX}/FINAL_COMPARISON_REPORT.md${NC}"
    echo -e "${BLUE}📋 完整日志: $LOG_FILE${NC}"

    # 更新进度文件为完成状态
    cat > "$PROGRESS_FILE" << EOF
{
    "start_time": "$(date -Iseconds -d "$START_TIME")",
    "end_time": "$(date -Iseconds)",
    "status": "completed",
    "total_experiments": $total_count,
    "completed_experiments": $success_count,
    "success_rate": $(echo "scale=2; $success_count/$total_count*100" | bc)%,
    "log_file": "$LOG_FILE",
    "results_dir": "experiment_results_${BACKUP_PREFIX}"
}
EOF
    echo ""
    echo -e "${YELLOW}💡 下一步建议:${NC}"
    echo -e "${YELLOW}1. 查看各实验的详细报告${NC}"
    echo -e "${YELLOW}2. 对比三种干预方式的效果差异${NC}"
    echo -e "${YELLOW}3. 分析信任度变化的统计意义${NC}"
}

# 捕获Ctrl+C信号，确保配置文件能恢复
trap 'log_warning "⚠️ 实验被中断，正在恢复配置..."; restore_original_config; exit 1' INT

# 运行主程序
main "$@"
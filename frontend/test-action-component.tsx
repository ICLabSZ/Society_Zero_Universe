/** @format */

"use client"

import { useState } from "react"
import { ActionComponent } from "../app/dashboard/pro/components/chat-panel/components/action-component"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function TestActionComponent() {
	const [showTest, setShowTest] = useState(false)

	const testCases = [
		{
			name: "创建智能体测试",
			props: {
				tool: "create_agent",
				tool_params: {
					name: "测试智能体",
					description: "这是一个测试智能体",
					type: "assistant"
				},
				status: "completed" as const,
				hint: "创建智能体"
			}
		},
		{
			name: "创建环境测试",
			props: {
				tool: "create_environment",
				tool_params: {
					name: "测试环境",
					description: "这是一个测试环境"
				},
				status: "completed" as const,
				hint: "创建模拟空间"
			}
		},
		{
			name: "创建逻辑测试",
			props: {
				tool: "create_logic",
				tool_params: {
					name: "测试逻辑",
					description: "这是一个测试逻辑"
				},
				status: "completed" as const,
				hint: "创建控制逻辑"
			}
		},
		{
			name: "创建调度测试",
			props: {
				tool: "create_schedule",
				tool_params: {
					name: "测试调度",
					description: "这是一个测试调度"
				},
				status: "completed" as const,
				hint: "创建实验流程"
			}
		},
		{
			name: "非资产相关工具测试",
			props: {
				tool: "send_email",
				tool_params: {
					to: "test@example.com",
					subject: "测试邮件"
				},
				status: "completed" as const,
				hint: "发送邮件"
			}
		}
	]

	return (
		<div className="container mx-auto p-4 max-w-4xl">
			<Card className="mb-6">
				<CardHeader>
					<CardTitle>ActionComponent 资产界面触发功能测试</CardTitle>
					<CardDescription>
						测试LLM输出中的Action组件是否能自动触发相应的资产界面显示
					</CardDescription>
				</CardHeader>
				<CardContent>
					<div className="space-y-4">
						<p className="text-sm text-muted-foreground">
							点击下面的测试用例来验证功能：
						</p>

						<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
							{testCases.map((testCase, index) => (
								<Card key={index} className="border-dashed">
									<CardHeader className="pb-3">
										<CardTitle className="text-sm">{testCase.name}</CardTitle>
									</CardHeader>
									<CardContent>
										<ActionComponent {...testCase.props} />
									</CardContent>
								</Card>
							))}
						</div>

						<div className="mt-6 p-4 bg-muted rounded-lg">
							<h3 className="font-medium mb-2">使用说明：</h3>
							<ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
								<li>每个Action组件会自动检测工具类型</li>
								<li>资产相关工具（agent、environment、logic、schedule）会自动触发对应界面</li>
								<li>非资产相关工具不会触发界面切换</li>
								<li>打开浏览器控制台查看详细的触发日志</li>
								<li>观察右侧是否会自动显示对应的资产界面</li>
							</ol>
						</div>
					</div>
				</CardContent>
			</Card>
		</div>
	)
}
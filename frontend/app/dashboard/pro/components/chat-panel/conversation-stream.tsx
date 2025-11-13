"use client"

import { useState } from "react"
import { MessageGroup } from "./message-group"
import type { RenderableComponent } from "../core/component-registry"

interface Message {
  id: string
  author: "user" | "agent"
  components: RenderableComponent[]
  timestamp: Date
}

export function ConversationStream() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      author: "user",
      components: [
        {
          type: "Text",
          props: { content: "Can you help me create a React component for a todo list?" },
        },
      ],
      timestamp: new Date(),
    },
    {
      id: "2",
      author: "agent",
      components: [
        {
          type: "Text",
          props: { content: "I'll help you create a React todo list component. Let me break this down into steps:" },
        },
        {
          type: "Plan",
          props: {
            steps: [
              { title: "Create the component structure", status: "completed" },
              { title: "Add state management for todos", status: "completed" },
              { title: "Implement add/remove functionality", status: "running" },
              { title: "Add styling with Tailwind CSS", status: "pending" },
            ],
          },
        },
        {
          type: "Code",
          props: {
            language: "tsx",
            code: `import { useState } from 'react'

interface Todo {
  id: string
  text: string
  completed: boolean
}

export function TodoList() {
  const [todos, setTodos] = useState<Todo[]>([])
  const [input, setInput] = useState('')

  const addTodo = () => {
    if (input.trim()) {
      setTodos([...todos, {
        id: Date.now().toString(),
        text: input,
        completed: false
      }])
      setInput('')
    }
  }

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold mb-4">Todo List</h2>
      {/* Component implementation continues... */}
    </div>
  )
}`,
            status: "success",
          },
        },
        {
          type: "Action",
          props: {
            tool_name: "create_file",
            tool_params: { filename: "TodoList.tsx", content: "..." },
            status: "success",
            ui_hint: "button",
          },
        },
      ],
      timestamp: new Date(),
    },
  ])

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-6">
      {messages.map((message) => (
        <MessageGroup key={message.id} message={message} />
      ))}
    </div>
  )
}

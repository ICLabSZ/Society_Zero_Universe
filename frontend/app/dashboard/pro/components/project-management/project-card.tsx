import { type Project } from "@/app/dashboard/pro/lib/project-service";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Trash2, Play, Clock, CalendarDays, FolderKanban } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface ProjectCardProps {
  project: Project;
  onSelect: (projectId: string) => void;
  onDelete: (projectId: string) => void;
  viewMode: 'grid' | 'list';
}

const PlaceholderImage = ({ id }: { id: string }) => {
  const bgColor = id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % 360;
  return (
    <div
      className="w-full h-32 rounded-t-lg"
      style={{
        backgroundImage: `linear-gradient(45deg, hsl(${bgColor}, 90%, 85%), hsl(${bgColor + 60}, 90%, 85%))`,
      }}
    />
  );
};

export function ProjectCard({ project, onSelect, onDelete, viewMode }: ProjectCardProps) {
  const formatDateTime = (input: string | number | undefined | null) => {
    if (input === undefined || input === null) return "N/A";
    let normalizedInput: string | number = input;
    if (typeof input === "number") {
      normalizedInput = input < 1_000_000_000_000 ? input * 1000 : input;
    }
    const date = new Date(normalizedInput);
    if (isNaN(date.getTime())) return "N/A";

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const inputDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

    let datePart = '';
    if (inputDate.getTime() === today.getTime()) {
        datePart = '今天';
    } else if (inputDate.getTime() === yesterday.getTime()) {
        datePart = '昨天';
    } else {
        datePart = new Intl.DateTimeFormat('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    }

    const timePart = new Intl.DateTimeFormat('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(date);

    return `${datePart} ${timePart}`;
  }

  const lastUpdated = formatDateTime(project.updated_at);
  const createdAt = formatDateTime(project.created_at);

  if (viewMode === 'list') {
    return (
      <Card className="transition-all duration-300 ease-in-out hover:shadow-lg hover:border-primary/60 border-transparent border">
        <div className="flex items-center p-4">
          <div className="p-3 mr-5 bg-primary/10 rounded-lg">
            <FolderKanban className="w-6 h-6 text-primary" />
          </div>

          <div className="flex-grow">
            <p className="font-bold text-xl mb-1">{project.name || `项目 ${project.id.slice(-8)}`}</p>
            <div className="flex items-center gap-5 text-sm text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" />
                <span>创建于 {createdAt}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>更新于 {lastUpdated}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-4">
            <Button onClick={() => onSelect(project.id)} className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm hover:shadow-md transition-all duration-200">
              <Play className="mr-2 h-4 w-4" /> 进入
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full bg-white dark:bg-gray-800">
                  <Trash2 className="h-5 w-5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-white dark:bg-gray-800 max-w-sm mx-4">
                <AlertDialogHeader>
                  <AlertDialogTitle>确定要删除此项目吗？</AlertDialogTitle>
                  <AlertDialogDescription>
                    此操作无法撤销。这将永久删除项目 "{project.name || `项目 ${project.id.slice(-8)}`}" 及其所有相关数据。
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogAction onClick={() => onDelete(project.id)} className="bg-destructive hover:bg-destructive/90">删除</AlertDialogAction>
                  <AlertDialogCancel>取消</AlertDialogCancel>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </Card>
    );
  }

  // Grid View
  return (
    <Card className="flex flex-col justify-between transition-all duration-300 ease-in-out hover:shadow-xl hover:-translate-y-1.5 border-transparent hover:border-primary/50 overflow-hidden rounded-xl">
      <CardHeader className="p-0">
        <PlaceholderImage id={project.id} />
      </CardHeader>
      <div className="p-5 flex-grow flex flex-col">
        <CardTitle className="text-lg font-bold truncate mb-2">{project.name || `项目 ${project.id.slice(-8)}`}</CardTitle>
        <div className="space-y-2 text-sm text-muted-foreground flex-grow">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4" />
            <span>{createdAt}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4" />
            <span>{lastUpdated}</span>
          </div>
        </div>
      </div>
      <CardFooter className="p-5 pt-0 flex justify-between gap-3 bg-transparent">
        <Button onClick={() => onSelect(project.id)} className="flex-grow bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm hover:shadow-md transition-all duration-200">
          <Play className="mr-2 h-4 w-4" /> 进入
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="icon" className="shrink-0 hover:border-destructive hover:text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="bg-white dark:bg-gray-800 max-w-sm mx-4">
            <AlertDialogHeader>
              <AlertDialogTitle>确定要删除此项目吗？</AlertDialogTitle>
              <AlertDialogDescription>
                此操作无法撤销。这将永久删除项目 "{project.name || `项目 ${project.id.slice(-8)}`}" 及其所有相关数据。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogAction onClick={() => onDelete(project.id)} className="bg-destructive hover:bg-destructive/90">删除</AlertDialogAction>
              <AlertDialogCancel>取消</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardFooter>
    </Card>
  )
}

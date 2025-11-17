// 通用实验卡片组件 - 备份
  const ExperimentCard = ({ experiment }: { experiment: UnifiedExperiment }) => {
    // 临时的公共案例ID列表
    const publicCaseIds = [
      "9db92f3b-21d4-46d6-bb55-5db53bd02b30",
      "42372dbc-f71d-47d4-87cc-f740c7a743de",
    ];
    const isPublicCase = experiment.version === 'basic' && (experiment.user_id === 'public' || publicCaseIds.includes(experiment.id));

    const progress = experiment.version === 'basic' && experiment.expected_tick_count && experiment.tick_count
      ? (experiment.tick_count / experiment.expected_tick_count) * 100
      : 0

    return (
      <Card
        className="group hover:shadow-lg transition-all duration-300 border-0 shadow-md bg-gradient-to-br from-white to-gray-50/50 cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
        onClick={() => handleExperimentClick(experiment.id)}
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg group-hover:text-blue-600 transition-colors leading-6 overflow-hidden"
                          style={{
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical'
                          }}>
                  {experiment.name}
                </CardTitle>
                {/* 版本标识 */}
                <Badge
                  variant={experiment.version === 'pro' ? 'default' : 'secondary'}
                  className="text-xs px-2 py-1"
                >
                  {experiment.version === 'pro' ? (
                    <span className="flex items-center gap-1">
                      <Code className="w-3 h-3" />
                      Pro
                    </span>
                  ) : (
                    'Basic'
                  )}
                </Badge>
              </div>
              {getStatusBadge(experiment.status)}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); router.push(`/dashboard/experiment/running?experimentID=${experiment.id}`) }}>
                  <Eye className="w-4 h-4 mr-2" />
                  查看详情
                </DropdownMenuItem>
                {!isPublicCase && (
                  <DropdownMenuItem
                    className="text-red-600 focus:text-red-700 focus:bg-red-50"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteExperiment(experiment.id)
                    }}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    删除
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>
      </Card>
    )
  }
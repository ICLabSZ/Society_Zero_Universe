import asyncio
import datetime
import json
import sys
import os
import uuid
import urllib.parse
from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, APIRouter, BackgroundTasks, Response, File, UploadFile, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn
from typing import Optional, Dict, Any, List

# 添加项目根目录到 sys.path
current_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(current_dir)
frontend_root = os.path.join(project_root, "frontend")
sys.path.insert(0, project_root)

from src.basic.utils import llms
from src.basic.structure import STRUCTURE_MAP
from basic_core.data_collector import DataCollector
from basic_core.experiment_manager import ExperimentListManager, Experiment
from src.basic.utils.llms import LLMClient
from src.basic.utils.view_model_transform import transform_schema_for_ui
from src.basic.config import mcps, qwen3_llm_no_thinking,gpt4_1_llm
from api.components.auth_middleware import AuthMiddleware
# from api.models_v4 import ExperimentCreate, ExperimentUpdate, SimulationData, MetaData, BlueprintCreate, BlueprintOut, ActorCreate, ActorOut, SimulationStart
# from api.models import ExperimentCreate, ExperimentUpdate, SimulationData, MetaData, BlueprintCreate, BlueprintOut, ActorCreate, ActorOut, SimulationStart
from api.components.models import ActorOut, ExperimentCreate, BlueprintCreate, MetaData


# 全局实例
experiment_manager = ExperimentListManager(llm=gpt4_1_llm, default_mcp_config=mcps)

# FastAPI 事件处理
async def lifespan(app: FastAPI):
    # 将加载实验的任务放到后台执行
    async def initial_experiment_task():
        await experiment_manager.load_all_experiments_on_startup()
        await experiment_manager.resume_running_experiments()
    asyncio.create_task(initial_experiment_task())

    yield
    print("Society0 正在关闭，执行最终的保存...")
    await experiment_manager.save_all_on_shutdown()

app = FastAPI(
    title="Society Zero Simulation API",
    description="API for running simulations and retrieving data from Society Zero.",
    version="0.5.0",
    lifespan=lifespan
)

# 统一在 state 上注入用户信息，避免下游取 request.state.user_id 报错
app.add_middleware(AuthMiddleware)


# CORS 配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # 这里允许了所有请求
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_current_user(request: Request):
    user_id = request.state.user_id
    if user_id is None:
        raise HTTPException(status_code=401, detail="未授权访问，请先登录")
    return user_id

# 测试连接 API
@app.get("/api/basic/ping", tags=["System"], summary="测试API连接")
async def ping():
    return JSONResponse({
        "status": "success",
        "message": "API连接成功",
        "version": "0.5.0",
        "timestamp": str(uuid.uuid4())
    })


# v5 API 设计
router = APIRouter(prefix="/api/basic", tags=["ExperimentBasic"])

# 获取可用的 structure
@router.get("/structures")
async def get_structures():
    data = [
        transform_schema_for_ui({
            "name": structure_name,
            "description": STRUCTURE_MAP[structure_name].desc,
            "config": STRUCTURE_MAP[structure_name].Config.model_json_schema()
        })
        for structure_name in STRUCTURE_MAP.keys()
    ]
    return data


# TODO: /models 获取可用的模型

# 获取所有实验（仅限管理员或特定权限用户）
@router.get("/experiments/all")
async def get_all_experiments(request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id
    user_role = request.headers.get("X-User-Role")

    # 检查用户是否有权限访问所有实验
    # 使用用户角色判断，而不是硬编码的用户ID
    is_admin = user_role == "admin"

    if not is_admin:
        raise HTTPException(status_code=403, detail="您没有权限访问所有实验")

    # 获取所有实验，包括default_user的实验
    all_experiments = []
    for exp in experiment_manager.experiments.values():
        all_experiments.append(exp.get_status())

    return all_experiments

# 分配实验权限
@router.post("/experiments/{experiment_id}/assign")
async def assign_experiment(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id
    user_role = request.headers.get("X-User-Role")

    # 检查用户是否有权限分配实验
    # 使用用户角色判断，而不是硬编码的用户ID
    is_admin = user_role == "admin"

    if not is_admin:
        raise HTTPException(status_code=403, detail="您没有权限分配实验")

    # 获取实验
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    # 检查实验是否属于default_user
    if experiment.user_id != "default_user":
        raise HTTPException(status_code=400, detail="只能分配默认用户的实验")

    # 分配实验权限
    experiment.user_id = user_id

    # 保存实验
    experiment_manager._save_experiment_callback(experiment_id)

    return {"message": "实验权限已成功分配"}

# TODO: /experiments/create 创建实验 (prompt, structure_type, model)
@router.post("/experiments/create")
async def create_experiment(data: ExperimentCreate, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    experiment = experiment_manager.create_experiment(
        idea=data.idea,
        structure=data.structure,
        model=data.model,
        user_id=user_id  # 传入用户ID
    )
    return experiment.get_status()

# 以下都会添加prefix /experiments/{experiment_id}
# TODO: /blueprint/stream 生成蓝图 (prompt, [current_blueprint] -> blueprint json /sse/ json patch)
@router.post("/experiments/{experiment_id}/blueprint/stream")
async def generate_blueprint(experiment_id: str, data: BlueprintCreate, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    async def event_generator():
        async for patch in experiment.generate_blueprint(
                data.idea,
                data.structure,
                data.model,
                experiment.blueprint
            ):
            # print("to: patch", patch.to_string())
            messgae = json.dumps(patch.to_string(), ensure_ascii=False)
            yield f"data: {messgae}\n\n"
            await asyncio.sleep(0.01)
    return StreamingResponse(event_generator(), media_type="text/event-stream")


# TODO: /blueprint 获取蓝图 (experiment_id -> blueprint json)
@router.get("/experiments/{experiment_id}/blueprint")
async def get_blueprint(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    return experiment.blueprint

@router.patch("/experiments/{experiment_id}/blueprint")
async def edit_blueprint(experiment_id: str, patch: List[Dict[str, Any]], request: Request):
    """
    使用JSON Patch安全地编辑蓝图。
    请求体应该是一个JSON Patch操作数组，例如:
    [
        {"op": "replace", "path": "/world_logic", "value": "新的世界逻辑..."}
    ]
    """
    user_id = request.state.user_id
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    success, result = experiment.edit_blueprint(patch)

    if not success:
        raise HTTPException(status_code=400, detail=str(result))

    return result

# TODO: /code_rules/stream 生成代码规则 (experiment_id -> code_rules /sse/ json patch)
@router.post("/experiments/{experiment_id}/code_rules/stream")
async def stream_code_rules(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    async def event_generator():
        async for chunk in experiment.generate_code_rules():
            chunk = json.dumps({"chunk": chunk}, ensure_ascii=False)
            yield f"data: {chunk}\n\n"
    return StreamingResponse(event_generator(), media_type="text/event-stream")


# TODO: 这里将来要删掉
class ExplainCodeRules(BaseModel):
    code_rules: str
@router.post("/experiments/{experiment_id}/code_rules/explain")
async def explain_code_rules(experiment_id: str, data: ExplainCodeRules, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    # 这里直接调用大模型来流式输出，解释代码

    async def event_generator():
        prompt = f""" 你是一个代码规则解释器，请根据代码规则，解释代码规则的含义。请注意这个代码所处的上下文。这是一个基于大模型的社会仿真模拟系统。代码中是一个class，里面包含一些以 on, before, after, 开头的方法，是钩子方法，会在模拟的某个阶段调用。register_tools 方法则是利用mcps的能力，给这个模拟系统中的智能体注册的一些工具，这些工具可以被智能体主动调用。你需要解释一下有哪些工具。由于这个系统是面向非技术开发用户的，因此不需要做技术解释，而是用通俗易懂的语言来解释。

        代码规则：
        {data.code_rules}
        """

        async for chunk in await llms.qwen3_llm_client.ask_stream(prompt):
            if chunk.choices and chunk.choices[0].delta.content:
                content = chunk.choices[0].delta.content
                json_str = json.dumps({"chunk": content}, ensure_ascii=False)
                yield f"data: {json_str}\n\n"
    return StreamingResponse(event_generator(), media_type="text/event-stream")


# TODO: /code_rules 获取代码规则 (experiment_id -> code_rules)
@router.get("/experiments/{experiment_id}/code_rules")
async def get_code_rules(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    return experiment.code_rules

# TODO: /code_rules/edit 编辑代码规则(调整某个field等, -> json patch)
class CodeRulesEdit(BaseModel):
    code_rules: str
@router.post("/experiments/{experiment_id}/code_rules/edit")
async def edit_code_rules(experiment_id: str, data: CodeRulesEdit, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    experiment.code_rules = data.code_rules
    return {"message": "代码规则已更新"}


# TODO: /actors/generate 生成actors (experiment_id -> actors /sse/ json patch)
@router.post("/experiments/{experiment_id}/actors/generate")
async def generate_actors(experiment_id: str, background_tasks: BackgroundTasks =...):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    if not experiment.blueprint:
        raise HTTPException(status_code=400, detail="实验中没有有效的 blueprint (请先生成 blueprint)")

    async def generate_actors_task():
        await experiment.generate_actors(experiment.data_collector)
        await experiment.initialize()
        experiment_manager._save_experiment_callback(experiment.id)
    background_tasks.add_task(generate_actors_task)
    return {
        "message": "Actors 生成任务已在后台启动",
        "experiment_id": experiment.id
    }

@router.get("/experiments/{experiment_id}/actors/generate/status")
async def get_actors_generation_status(experiment_id: str):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    status = getattr(experiment, "actor_gen_status", {"status": "idle", "progress": 0, "message": "未找到生成任务。"})
    return status

@router.get("/experiments/{experiment_id}/actors")
async def get_actors(experiment_id: str):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    # 假设 Actor0 类有 to_dict() 方法
    return [ actor for actor in experiment.actors.values()]

@router.patch("/experiments/{experiment_id}/actors")
async def edit_actors(experiment_id: str, operations: List[Dict[str, Any]], request: Request):
    """
    使用批量操作列表，事务性地编辑Actors。
    操作: {"op": "add", "actor_data": {...}}
          {"op": "update", "actor_id": "...", "patch": [...]}
          {"op": "remove", "actor_id": "..."}
    """
    user_id = request.state.user_id
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    success, result = experiment.edit_actors_batch(operations)

    if not success:
        raise HTTPException(status_code=400, detail=str(result))

    return result


# TODO: /actors/edit 编辑actors( 增、删、改 actor json -> json patch)
# TODO: /actors/export 导出actors (experiment_id -> actors json)
@router.post("/experiments/{experiment_id}/actors/export")
async def export_actors(experiment_id: str):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    if not experiment.actors:
        raise HTTPException(status_code=400, detail="实验中没有有效的 actors (请先生成 actors)")

    # 将 experiment.actors 转换为可序列化的格式 (例如，如果它们是 Pydantic 模型)
    actors_data = experiment.actors

    # 创建 JSON 字符串，ensure_ascii=False 用于正确显示中文等非 ASCII 字符
    json_content = json.dumps(actors_data, indent=4, ensure_ascii=False)

    # 设置文件名
    filename = f"actors_{experiment_id}.json"

    # 创建 Response 对象，设置 headers 触发下载
    return Response(
        content=json_content,
        media_type="application/json",
        headers={
            "Content-Disposition": f"attachment; filename={filename}"
        }
    )

# TODO: /actors/import 导入actors (actors json -> actors json)
@router.post("/experiments/{experiment_id}/actors/import")
async def import_actors(experiment_id: str, file: UploadFile = File(...)):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    # 验证文件类型
    if file.content_type != 'application/json':
        raise HTTPException(status_code=400, detail="文件类型错误，请上传JSON格式的文件")

    # 读取文件内容
    contents = await file.read()
    actors_data = json.loads(contents)

    # 导入actors
    success_count, failed_count = experiment.import_actors(actors_data)

    # 保存实验
    experiment_manager._save_experiment_callback(experiment.id)

    return {
        "message": f"成功导入{success_count}个Actor，失败{failed_count}个",
        "success_count": success_count,
        "failed_count": failed_count,
        "experiment_id": experiment.id,
        "actors_count": len(experiment.actors)
    }



@router.post("/experiments/{experiment_id}/initialize")
async def initialize_experiment(experiment_id: str, background_tasks: BackgroundTasks):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")

    async def initialize_task():
        try:
            await experiment.initialize()
        except Exception as e:
            # 打印详细错误以供调试
            import traceback
            traceback.print_exc()
            experiment.set_error(f"Initialization failed: {str(e)}")

    background_tasks.add_task(initialize_task)
    return {"message": "Experiment initialization task has been started in the background."}

# TODO: /start 启动实验 (experiment_id -> simulation_id)
@router.post("/experiments/{experiment_id}/start")
async def start_simulation(experiment_id: str, background_tasks: BackgroundTasks =...):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    if not experiment.actors:
        raise HTTPException(status_code=400, detail="实验中没有有效的 actors (请先生成 actors)")

    # 检查实验是否已初始化
    if not experiment.is_initialized:
        print(f"实验 {experiment_id} 未初始化，正在初始化...")
        await experiment.initialize()
        # raise HTTPException(status_code=400, detail=f"实验必须先初始化才能启动。当前状态: {experiment.status}")

    async def simulation_task():
        # 计算需要运行的tick数量
        tick_times = experiment.expected_tick_count - experiment.tick_count
        if tick_times <= 0:
            print(f"实验 {experiment_id} 已完成所有 ticks，正在重新运行... 设置tick_times为10")
            tick_times = 10

        await experiment.run_simulation(tick_times, experiment.data_collector)
        experiment_manager._save_experiment_callback(experiment.id)
    background_tasks.add_task(simulation_task)
    return {"message": "模拟任务已在后台启动", "experiment_id": experiment.id}



# TODO: /data 获取实验数据 (simulation_id -> data)
@router.get("/experiments/{experiment_id}/data")
async def get_experiment_data(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    return experiment.to_frontend_dict()


# TODO: /stop 停止实验 (simulation_id)
@router.post("/experiments/{experiment_id}/pause")
async def pause_simulation(experiment_id: str, request: Request):
    """
    暂停正在运行的实验
    """
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    # 暂停实验
    success, message = await experiment_manager.pause_experiment(experiment_id)
    if not success:
        raise HTTPException(status_code=400, detail=message)

    # 获取实验最新状态
    experiment = experiment_manager.get_experiment(experiment_id)
    return experiment.get_status()

# TODO: /resume 恢复实验 (simulation_id)
@router.post("/experiments/{experiment_id}/resume")
async def resume_simulation(experiment_id: str, request: Request, background_tasks: BackgroundTasks = None):
    """
    恢复已暂停的实验
    """
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id, include_public=False):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    # 在后台任务中恢复实验
    async def resume_task():
        try:
            # 恢复实验
            success, message = await experiment_manager.resume_experiment(experiment_id)
            if not success:
                print(f"恢复实验失败: {message}")
        except Exception as e:
            print(f"恢复实验出错: {str(e)}")

    if background_tasks:
        background_tasks.add_task(resume_task)
    else:
        # 创建一个后台任务
        asyncio.create_task(resume_task())

    # 获取实验最新状态
    experiment = experiment_manager.get_experiment(experiment_id)
    return experiment.get_status()

# TODO: /reset 重置实验 (simulation_id)
# TODO: /delete 删除实验 (simulation_id)
@router.delete("/experiments/{experiment_id}")
async def delete_experiment(experiment_id: str):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    experiment_manager.delete_experiment(experiment_id)
    return {"message": "实验已删除"}

# TODO: /list 获取实验列表，以及简要的信息
@router.get("/experiments/list", response_model=List[MetaData])
async def get_experiments_list(user_id: str = Depends(get_current_user)):

    # 获取该用户的实验列表
    user_experiments = experiment_manager.get_experiments_by_user(user_id)
    experiments = []
    for exp in user_experiments:
        exp_dict = exp.to_frontend_dict()
        # exp_dict["meta_data"]["user_id"] = exp_dict.get("user_id", user_id)
        experiments.append(MetaData(**exp_dict["meta_data"]))
    return experiments

# TODO: /status 获取实验状态 (experiment_id -> status)
@router.get("/experiments/{experiment_id}/status")
async def get_experiment_status(experiment_id: str, request: Request):
    # 从请求状态中获取用户ID
    user_id = request.state.user_id

    # 检查实验所有权
    if not experiment_manager.check_experiment_ownership(experiment_id, user_id):
        raise HTTPException(status_code=403, detail="您没有权限访问此实验")

    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    return experiment.get_status()


# TODO: /export 导出实验 (experiment_id -> experiment json)
@router.get("/experiments/{experiment_id}/export")
async def export_experiment(experiment_id: str):
    experiment = experiment_manager.get_experiment(experiment_id)
    if not experiment:
        raise HTTPException(status_code=404, detail="实验不存在")
    data = experiment.to_dict()

    json_content = json.dumps(data, indent=4, ensure_ascii=False)

    # Original filename which might contain non-ASCII chars
    original_filename = f"experiment_{experiment.name.replace(' ', '_')}_{experiment_id[:8]}.json"

    # An ASCII-only fallback filename for legacy clients
    ascii_fallback_filename = f"experiment_{experiment_id}.json"

    # Percent-encode the real filename for modern browsers (RFC 6266)
    utf8_encoded_filename = urllib.parse.quote(original_filename)

    # Construct the Content-Disposition header
    content_disposition = (
        f'attachment; filename="{ascii_fallback_filename}"; '
        f"filename*=UTF-8''{utf8_encoded_filename}"
    )

    return Response(
        content=json_content,
        media_type="application/json",
        headers={"Content-Disposition": content_disposition}
    )

# TODO: /import 导入实验 (experiment json -> experiment json)
@router.post("/experiments/import")
async def import_experiment(file: UploadFile = File(...)):
    if file.content_type != 'application/json':
        raise HTTPException(status_code=400, detail="文件类型错误，请上传JSON格式的文件")
    contents = await file.read()
    data = json.loads(contents)
    experiment, error = experiment_manager.import_experiment(data)
    if error:
        raise HTTPException(status_code=400, detail=error)
    return {"message": "实验导入成功", "experiment_id": experiment.id}

# 获取MCP列表
@router.get("/mcps")
async def get_mcps():
    """
    返回系统中实际可用的MCP列表
    """
    # 从mcp_manager中获取当前可用的MCPs
    # 移除模拟或测试用的MCP
    available_mcps = []

    for mcp_name, mcp_config in experiment_manager._mcp_configs.items():
        # 跳过被注释掉或标记为mock的MCP
        if mcp_name.startswith("_") or "mock" in mcp_name.lower():
            continue

        available_mcps.append({
            "name": mcp_name,
            "id": mcp_name,
            "description": mcp_config.get("desc", f"{mcp_name}工具")
        })

    return available_mcps

# 在主app中注册router_v4
app.include_router(router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main_basic:app", host="0.0.0.0", port=8001, reload=False)

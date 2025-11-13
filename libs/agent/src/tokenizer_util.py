"""
Token计算工具类

提供统一的token计算接口，支持缓存和自定义tokenizer函数。
"""

import hashlib
from typing import Optional, Callable, Dict
import logging

logger = logging.getLogger(__name__)


class TokenizerUtil:
    """Token计算工具类，提供缓存和可配置的token计算功能"""
    
    _tokenizer = None
    _cache: Dict[str, int] = {}
    _custom_tokenizer: Optional[Callable[[str], int]] = None
    
    # 格式化标签的静态token开销
    FORMAT_TOKEN_COSTS = {
        'thought': 6,      # <thought></thought> 约6个token
        'action': 4,       # <action></action> 约4个token  
        'observation': 6,  # <observation></observation> 约6个token
        'error': 4,        # <error></error> 约4个token
        'final_answer': 0, # 最终答案不需要额外标签
    }
    
    @classmethod
    def set_custom_tokenizer(cls, tokenizer_func: Callable[[str], int]) -> None:
        """设置自定义tokenizer函数
        
        Args:
            tokenizer_func: 接受字符串返回token数量的函数
        """
        cls._custom_tokenizer = tokenizer_func
        logger.info("Custom tokenizer function set")
    
    @classmethod
    def count_tokens(cls, text: str, component_type: Optional[str] = None) -> int:
        """计算文本的token数量，包含格式化开销
        
        Args:
            text: 要计算的文本内容
            component_type: 组件类型，用于添加格式化token开销
            
        Returns:
            int: token数量（包含格式化开销）
        """
        if not text:
            base_tokens = 0
        else:
            # 检查缓存
            text_hash = cls._get_text_hash(text)
            if text_hash in cls._cache:
                base_tokens = cls._cache[text_hash]
            else:
                # 计算基础token数量
                base_tokens = cls._calculate_base_tokens(text)
                # 缓存结果
                cls._cache[text_hash] = base_tokens
        
        # 添加格式化开销
        format_cost = cls.FORMAT_TOKEN_COSTS.get(component_type, 0)
        total_tokens = base_tokens + format_cost
        
        logger.debug(f"Token calculation: text={len(text)} chars, base={base_tokens}, format={format_cost}, total={total_tokens}")
        return total_tokens
    
    @classmethod
    def _calculate_base_tokens(cls, text: str) -> int:
        """计算基础token数量"""
        if cls._custom_tokenizer:
            return cls._custom_tokenizer(text)
        else:
            return cls._default_count_tokens(text)
    
    @classmethod
    def _default_count_tokens(cls, text: str) -> int:
        """默认使用OpenAI tokenizer计算token"""
        try:
            if cls._tokenizer is None:
                import tiktoken
                cls._tokenizer = tiktoken.get_encoding("cl100k_base")  # GPT-4编码
            return len(cls._tokenizer.encode(text))
        except ImportError:
            logger.warning("tiktoken not available, using character-based estimation")
            # 回退到字符估算（粗略估计：1 token ≈ 4 characters）
            return len(text) // 4
        except Exception as e:
            logger.error(f"Token calculation failed: {e}")
            return len(text) // 4
    
    @classmethod
    def _get_text_hash(cls, text: str) -> str:
        """获取文本的哈希值用于缓存"""
        return hashlib.md5(text.encode('utf-8')).hexdigest()
    
    @classmethod
    def clear_cache(cls) -> None:
        """清空token计算缓存"""
        cls._cache.clear()
        logger.info("Token cache cleared")
    
    @classmethod
    def get_cache_stats(cls) -> Dict[str, int]:
        """获取缓存统计信息"""
        return {
            'cache_size': len(cls._cache),
            'total_cached_tokens': sum(cls._cache.values())
        }
    
    @classmethod
    def count_messages_tokens(cls, messages: list) -> int:
        """计算消息列表的总token数量（用于LLM调用）
        
        Args:
            messages: OpenAI格式的消息列表
            
        Returns:
            int: 总token数量
        """
        total_tokens = 0
        for message in messages:
            role = message.get('role', '')
            content = message.get('content', '')
            
            # 计算内容token
            content_tokens = cls._calculate_base_tokens(content)
            
            # 添加消息格式开销（role等）
            format_overhead = 4  # 每条消息约4个token的格式开销
            
            total_tokens += content_tokens + format_overhead
        
        # 添加对话格式的额外开销
        conversation_overhead = 3  # 对话开始/结束的额外开销
        total_tokens += conversation_overhead
        
        return total_tokens

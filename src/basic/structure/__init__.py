from src.basic.structure.city import City
from src.basic.structure.network import Network
from src.basic.structure.base import BaseStructure
from src.basic.structure.plain import Plain

STRUCTURE_MAP: dict[str, type[BaseStructure]] = {
    "City": City,
    "Network": Network,
    "Plain": Plain,
}

__all__ = ["City", "Network", "BaseStructure", "STRUCTURE_MAP", "Plain"]
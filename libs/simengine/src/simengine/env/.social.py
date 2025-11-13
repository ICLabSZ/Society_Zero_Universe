from ..environment import Environment

class SocialNetworkEnv(Environment):
    """An environment representing a social network.

    This environment could manage relationships, posts, and messages between agents.
    """
    def __init__(self, state=None):
        # Default state for a social network
        default_state = {
            "graph": {},
            "posts": [],
            "total_users": 0
        }
        if state:
            default_state.update(state)

        super().__init__(type="social_network", state=default_state)

    def add_user(self, agent_id):
        """Add a user to the social network."""
        if agent_id not in self.state["graph"]:
            self.state["graph"][agent_id] = {"friends": []}
            self.state["total_users"] += 1

    def form_friendship(self, agent_id_1, agent_id_2):
        """Form a friendship between two users."""
        self.add_user(agent_id_1) # Ensure users exist
        self.add_user(agent_id_2)

        self.state["graph"][agent_id_1]["friends"].append(agent_id_2)
        self.state["graph"][agent_id_2]["friends"].append(agent_id_1)

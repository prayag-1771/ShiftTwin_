"""Puts the demo back to its three sample stations. Deletes every other station.

    python -m shifttwin_api.reset

It uses the same DATABASE_URL as the API, so set it to reset the online demo.
A command, not a route: the API has no accounts, and a public reset button
would let anyone wipe the demo.
"""

from .store import Store, database_url

if __name__ == "__main__":
    Store().reset()
    print(f"Reset to the three sample stations in {database_url().split('@')[-1]}")

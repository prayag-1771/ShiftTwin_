import pytest
from fastapi.testclient import TestClient

from shifttwin_api.main import app, get_store
from shifttwin_api.store import Store, database_url
from shifttwin_contracts import Joint, SearchUpdate


@pytest.fixture
def client(tmp_path):
    store = Store(f"sqlite:///{tmp_path / 'test.db'}")
    store.add_samples()
    app.dependency_overrides[get_store] = lambda: store
    yield TestClient(app)
    app.dependency_overrides.clear()
    store.engine.dispose()


def new_station(client):
    first = client.get("/stations").json()[0]
    keep = ("name", "site", "task", "population", "limits")
    return {**{key: first[key] for key in keep}, "name": "My station"}


def test_starts_with_three_samples(client):
    rows = client.get("/stations").json()
    assert len(rows) == 3
    assert all(row["result"]["source"] == "sample" for row in rows)


def test_create_optimise_edit_delete(client):
    body = new_station(client)
    created = client.post("/stations", json=body)
    assert created.status_code == 201
    path = f"/stations/{created.json()['id']}"
    assert created.json()["result"] is None

    assert client.post(f"{path}/optimise").json()["result"]["candidates"]
    assert client.get(path).json()["result"] is not None

    body["task"]["load_kg"] = 20
    edited = client.put(path, json=body).json()
    assert edited["task"]["load_kg"] == 20
    assert edited["result"] is None, "an edited station must not keep its old result"

    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404


def test_a_station_keeps_how_everyone_in_its_clip_moved(client):
    person = {"label": "Worker 1", "stature_cm": 170, "seconds": [0, 0.1],
              "points": [[0] * 3 * len(Joint)] * 2, "carries": [{"pick": 0, "place": 0.1}]}
    clip = {"people": [person, {**person, "label": "Worker 2"}], "lift_by": "Worker 2"}
    created = client.post("/stations", json={**new_station(client), "clip": clip}).json()
    assert client.get(f"/stations/{created['id']}").json()["clip"] == clip
    assert client.post("/stations", json=new_station(client)).json()["clip"] is None


def test_everyone_at_a_station_gets_their_own_result(client):
    body = new_station(client)
    second = {"label": "Worker 2", "task": {**body["task"], "load_kg": 5}, "limits": body["limits"]}
    body["others"] = [second]
    path = f"/stations/{client.post('/stations', json=body).json()['id']}"

    *_, last = live(client, path, who="Worker 2")
    saved = client.get(path).json()
    assert saved["result"] is None
    assert saved["others"][0]["result"] == last.result.model_dump(mode="json")
    live(client, path)
    both = client.get(path).json()
    assert both["result"] and both["others"] == saved["others"]
    assert both["result"]["before"] != both["others"][0]["result"]["before"]

    # New limits for one person leave the other's result alone.
    body["others"] = [{**second, "limits": {"pick_height_cm": {"min": 20, "max": 60}}}]
    edited = client.put(path, json=body).json()
    assert edited["result"] == both["result"]
    assert edited["others"][0]["result"] is None

    assert client.post(f"{path}/search", params={"who": "Worker 3"}).status_code == 404


@pytest.mark.parametrize("load", [0, -5, "heavy"])
def test_bad_input_is_refused(client, load):
    body = new_station(client)
    body["task"]["load_kg"] = load
    assert client.post("/stations", json=body).status_code == 422


def test_all_modules_are_mounted(client):
    paths = client.get("/openapi.json").json()["paths"]
    assert {"/engine/optimise", "/vision/measure", "/advisor/explain"} <= set(paths)


def test_hosted_postgres_urls_work(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@host/db")
    assert database_url() == "postgresql+psycopg://u:p@host/db"


def test_reset_brings_back_only_the_samples(client):
    samples = {row["id"] for row in client.get("/stations").json()}
    client.post("/stations", json=new_station(client))
    client.delete(f"/stations/{next(iter(samples))}")
    app.dependency_overrides[get_store]().reset()
    assert {row["id"] for row in client.get("/stations").json()} == samples


def test_an_edit_during_the_search_is_not_undone(client, monkeypatch):
    import shifttwin_api.main as main

    body = new_station(client)
    path = f"/stations/{client.post('/stations', json=body).json()['id']}"
    search = main.post_optimise

    def edit_while_searching(request):
        client.put(path, json={**body, "name": "Edited meanwhile"})
        return search(request)

    monkeypatch.setattr(main, "post_optimise", edit_while_searching)
    assert client.post(f"{path}/optimise").status_code == 409
    assert client.get(path).json()["name"] == "Edited meanwhile"


def test_a_station_deleted_during_the_search_stays_deleted(client, monkeypatch):
    import shifttwin_api.main as main

    path = f"/stations/{client.post('/stations', json=new_station(client)).json()['id']}"
    search = main.post_optimise

    def delete_while_searching(request):
        client.delete(path)
        return search(request)

    monkeypatch.setattr(main, "post_optimise", delete_while_searching)
    assert client.post(f"{path}/optimise").status_code == 404
    assert client.get(path).status_code == 404


def live(client, path, **who):
    response = client.post(f"{path}/search", params=who)
    assert response.status_code == 200
    return [SearchUpdate.model_validate_json(line) for line in response.text.splitlines()]


def test_the_live_search_saves_its_result(client):
    path = f"/stations/{client.post('/stations', json=new_station(client)).json()['id']}"
    first, *rounds, last = live(client, path)
    assert first.today and any(r.tried for r in rounds)
    assert client.get(path).json()["result"] == last.result.model_dump(mode="json")


def test_the_live_search_says_why_it_stopped(client):
    body = new_station(client)
    body["limits"] = {"pick_distance_cm": {"min": 119, "max": 120}}
    path = f"/stations/{client.post('/stations', json=body).json()['id']}"
    *_, last = live(client, path)
    assert last.problem and not last.result
    assert client.get(path).json()["result"] is None


def test_the_live_search_does_not_undo_an_edit(client, monkeypatch):
    import shifttwin_api.main as main

    body = new_station(client)
    path = f"/stations/{client.post('/stations', json=body).json()['id']}"
    search = main.live_search

    def edit_while_searching(request):
        client.put(path, json={**body, "name": "Edited meanwhile"})
        return search(request)

    monkeypatch.setattr(main, "live_search", edit_while_searching)
    *_, last = live(client, path)
    assert "changed this station" in last.problem
    assert client.get(path).json()["result"] is None

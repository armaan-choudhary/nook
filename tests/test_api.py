import pytest

from services.api.app import configure


@pytest.mark.parametrize(
    "env",
    [
        {},
        {"STAGE": "typo"},
        {"STAGE": "prod", "DEV_LOGIN": "1"},
        {"STAGE": "demo", "DEV_CLOCK": "1"},
        {"STAGE": "prod", "NEXT_PUBLIC_FIXTURE_MODE": "opt-in"},
        {"STAGE": "local", "AWS_LAMBDA_FUNCTION_NAME": "api"},
    ],
)
def test_unsafe_config_fails_closed(env):
    with pytest.raises(ValueError):
        configure({"WEB_ORIGIN": "https://app.example", **env})


def test_clock_and_origin():
    with pytest.raises(ValueError):
        configure(
            {"STAGE": "prod", "WEB_ORIGIN": "https://app.example"}, clock=lambda: None
        )
    for origin in ["*", "http://localhost:3000", "https://example.com/x"]:
        with pytest.raises(ValueError):
            configure({"STAGE": "prod", "WEB_ORIGIN": origin})


@pytest.mark.parametrize(
    "section,key,value",
    [
        ("season", "acceptingWishesUntil", "2027-01-01T00:00:00Z"),
        ("season", "secret", "hidden"),
        ("limits", "refreshSeconds", 0),
        ("limits", "minExchangeMembers", 3),
        ("limits", "privateKey", "hidden"),
    ],
)
def test_invalid_policy(section, key, value):
    import json

    from services.api.app import POLICY, validate_policy

    policy = json.loads(POLICY.read_text())
    policy[section][key] = value
    with pytest.raises(ValueError):
        validate_policy(policy)

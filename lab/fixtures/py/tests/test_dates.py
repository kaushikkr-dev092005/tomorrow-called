"""Known answers for the engine. Each test says when it should start failing."""
import datetime as dt, os, pathlib, socket

now = lambda: dt.datetime.now(dt.timezone.utc)

def test_coupon_is_valid():            # for good, from 2027-01-03T00:00Z
    assert now() < dt.datetime(2027, 1, 3, tzinfo=dt.timezone.utc)

def test_year_is_2026():               # for good, from 2027-01-01T00:00Z
    assert now().year == 2026

def test_not_a_saturday():             # some days, from 2027-01-02T00:00Z
    assert now().weekday() != 5

def test_odd_hour():                   # for good, from 2027-01-05T09:37:20Z
    assert now().timestamp() < 1799141840

def test_always_fine(): assert True

def test_already_broken(): assert False  # broken today: must never be reported

def test_needs_network():              # fails in both places: must never be reported
    socket.create_connection(("example.com", 80), 2)

def test_leaves_a_mess():              # would fail on a second run if disks were shared
    p = pathlib.Path("mess"); assert not p.exists(); p.write_text("x")

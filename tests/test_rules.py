"""Pure rules: who holds the speaker, counting go2rtc talkers, when the watchdog frees a turn."""

import pytest

from custom_components.go2rtc_talk.const import CONNECT_GRACE_S, MAX_TURN_S
from custom_components.go2rtc_talk.go2rtc_talkers import count_talkers
from custom_components.go2rtc_talk.speaker_turn import SpeakerBusy, SpeakerTurn
from custom_components.go2rtc_talk.watchdog import decide


def test_one_holder_at_a_time():
    turn = SpeakerTurn()
    changes = []
    turn.listen(lambda: changes.append(turn.turn))
    turn.claim("a", "Kitchen", "voice", 100)
    with pytest.raises(SpeakerBusy) as busy:
        turn.claim("b", "Hall", "voice", 101)
    assert busy.value.turn.holder == "Kitchen"
    assert turn.release("b") is False
    assert turn.release("a") is True
    assert turn.turn is None
    assert len(changes) == 2


def test_same_holder_reclaims_without_resetting_the_clock():
    turn = SpeakerTurn()
    turn.claim("a", "Kitchen", "voice", 100)
    again = turn.claim("a", "Kitchen", "phrase", 150)
    assert again.since == 100
    assert again.kind == "phrase"


def test_talkers_are_audio_only_connections():
    info = {
        "consumers": [
            {"medias": ["video, sendonly, H264", "audio, sendonly, OPUS"]},
            {"medias": ["audio, recvonly, OPUS/48000/2"]},
        ]
    }
    assert count_talkers(info) == 1
    assert count_talkers(None) == 0


def test_watchdog_frees_a_gone_holder_but_not_while_connecting_or_when_go2rtc_is_down():
    turn = SpeakerTurn()
    held = turn.claim("a", "Kitchen", "voice", 0)
    assert decide(held, 0, CONNECT_GRACE_S - 1) == "keep"
    assert decide(held, 0, CONNECT_GRACE_S + 1) == "free"
    assert decide(held, 1, CONNECT_GRACE_S + 1) == "keep"
    assert decide(held, None, CONNECT_GRACE_S + 1) == "keep"
    assert decide(held, 1, MAX_TURN_S + 1) == "free"


def test_watchdog_leaves_a_turn_home_assistant_is_playing():
    turn = SpeakerTurn()
    held = turn.claim("a", "Kitchen", "phrase", 0, in_home_assistant=True)
    assert decide(held, 0, CONNECT_GRACE_S + 60) == "keep"
    assert decide(held, 0, MAX_TURN_S + 1) == "free"

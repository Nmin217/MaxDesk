"""robot/pi/safety_inputs.py: normally-closed chains read with pull-ups (closed = 0, open/cut = 1), with a fake gpiozero."""
import os
import sys
import types
import unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO, "robot", "pi"))


class FakeButton:
    made = []

    def __init__(self, pin, pull_up=True, bounce_time=None):
        self.pin, self.pull_up, self.is_pressed = pin, pull_up, True   # chain closed: pin pulled low
        FakeButton.made.append(self)


class TestPins(unittest.TestCase):
    def setUp(self):
        FakeButton.made = []
        sys.modules['gpiozero'] = types.SimpleNamespace(Button=FakeButton)
        import safety_inputs
        self.si = safety_inputs

    def tearDown(self):
        sys.modules.pop('gpiozero', None)

    def test_pull_ups_and_closed_reads_zero_open_reads_one(self):
        read = self.si.gpio_reader({'front': '17', 'estop': '24'})
        self.assertEqual(sorted(b.pin for b in FakeButton.made), [17, 24])
        self.assertTrue(all(b.pull_up for b in FakeButton.made))
        self.assertEqual(read(), {'front': 0, 'estop': 0})
        FakeButton.made[0].is_pressed = False          # front chain open: pressed or wire cut
        self.assertEqual(read(), {'front': 1, 'estop': 0})

    def test_no_gpiozero_is_a_plain_error(self):
        sys.modules['gpiozero'] = None
        with self.assertRaises(Exception):
            self.si.gpio_reader({'front': '17'})


if __name__ == '__main__':
    unittest.main()

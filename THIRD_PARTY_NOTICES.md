# Third-party notices

## MediaPipe pose model

`vision/` finds the body with Google's
[MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)
(full model), under the Apache License 2.0. It isn't in this repository. It
downloads the first time a clip is measured, or when the container is built.

## Adaption and Qwen

The limits model is fine-tuned on [Adaption](https://adaptionlabs.ai) with its
Python SDK, starting from Qwen3.5-2B by the Qwen team. Neither the SDK nor any
model weights are in this repository. See
[`advisor/training/adaption/`](advisor/training/adaption).

## Anukriti

The website in `web/` is adapted in part from
[Anukriti](https://github.com/prayag-1771/Anukriti): its Next.js, Tailwind and
three.js setup, the sliding highlight on selected options, the hand-drawn SVG
charts, and the way a three.js scene starts, resizes and cleans up inside React.

The shift simulation in `engine/src/shifttwin_engine/simulation.py` is adapted
from Anukriti's simulation engine: running a model over a time axis, recording
named channels with units, and checking them against a limit.

ShiftTwin uses none of Anukriti's device physics, trained models or device data.

    MIT License

    Copyright (c) 2026 Anukriti AI Team

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

# Draft note to Paxa Labs

For the owner to send (decision 13 of the [proposal](design/proposal.md)). Nobody else contacts Paxa Labs. Fill in the
bracketed parts before sending; contact options are on <https://paxalabs.com>.

---

**Subject:** Paxa PoopeyASR 50M in a small on-device Chrome extension

Hello Paxa Labs team,

Thank you for releasing Paxa PoopeyASR-50M. I am building **Phut**, a Chrome extension for Thai and English voice
typing that runs your model entirely on the user's computer (onnxruntime-web, WebAssembly); no audio leaves the device.

To run it in the browser I converted `model.safetensors` (revision `da328c7`) to five ONNX graphs and quantised the
linear layers to int8 with onnxruntime's dynamic quantisation. The converted weights ship only inside the extension
package, under CC BY-SA 4.0, together with your LICENSE and NOTICE and a CHANGES.md that describes the conversion. The
extension's About page, its Chrome Web Store listing and its repository credit "Paxa PoopeyASR by Paxa Labs" with a
link to your model page, and say that the extension is not affiliated with or endorsed by Paxa Labs.

Since your Hugging Face repository is gated, I wanted to let you know about this use directly. If you would like the
credit worded differently, or have any concern about the converted weights being distributed this way, please tell me
and I will change it.

Repository: <https://github.com/tantee/speech-to-text-ext>

[Link to the extension in the Chrome Web Store, once published]

Best regards,
[Name]

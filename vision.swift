import Foundation
import Vision
let source = URL(fileURLWithPath: CommandLine.arguments[1])
let job = VNRecognizeTextRequest()
job.recognitionLevel = .accurate
job.recognitionLanguages = ["ru-RU", "en-US"]
try VNImageRequestHandler(url: source).perform([job])
for line in job.results ?? [] {
    if let text = line.topCandidates(1).first { print(text.string) }
}

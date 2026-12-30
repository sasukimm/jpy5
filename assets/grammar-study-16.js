(() => {
  const revisedExamples = {
    "ありがとうございます。注意していただかなければ忘れていたところでした。": "多得你提醒，唔係我就唔記得喇。",
  };

  function examples(pattern) {
    if (pattern.id !== "tokorodatta") return pattern.examples;
    return pattern.examples.map(([jp, zh]) => [jp, revisedExamples[jp] ?? zh]);
  }

  function renderComparison(pattern) {
    if (pattern.id !== "niyotte") return "";
    const explanation = "今課學的是原因用法，指出甚麼引致後面的結果。「～によって」亦可交代手段，或在被動句中指出誰做了該動作。";
    return `<p class="contrast-note"><b>辨析</b>${explanation}</p>`;
  }

  window.JPY5GrammarStudy = Object.freeze({ examples, note: pattern => pattern.note, renderComparison });
})();

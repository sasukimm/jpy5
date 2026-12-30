document.addEventListener("DOMContentLoaded",()=>{
  const vocab=window.JPY5_VOCABULARY.items,grammar=window.JPY5_DATA,readingData=window.JPY5_READING,listening=window.JPY5_CONVERSATION;
  const examples=grammar.patterns.reduce((n,pattern)=>n+pattern.examples.length,0),grammarTotal=grammar.patterns.length+examples;
  const count=(name,value)=>document.querySelectorAll('[data-count="'+name+'"]').forEach(node=>node.textContent=value);
  count('vocabulary',vocab.length);count('patterns',grammar.patterns.length);count('examples',examples);count('cards',grammarTotal);count('quiz',grammar.questions.length);count('reading',readingData.questions.length);count('find',readingData.find.length);count('words',readingData.vocab.length);count('sourceQuestions',readingData.sourceQuestions.length);count('dialogue',listening.dialogue.length);count('blanks',listening.listeningTargets.length);count('prompts',listening.sourcePrompts.length);count('expressions',listening.expressionExercises.reduce((total,group)=>total+group.items.length,0));
});

import {seedQuestions} from './data.js';

const average=values=>Math.round(values.reduce((sum,value)=>sum+value,0)/Math.max(1,values.length));
const report={levels:{},duplicateOptions:0,duplicateTexts:0};

for(const level of ['easy','medium','hard','exam']){
  const questions=seedQuestions.filter(question=>question.difficulty===level);
  const lengthCues=questions.filter(question=>{
    const correct=question.options[question.answer].length;
    const distractors=question.options.filter((_,index)=>index!==question.answer).map(option=>option.length);
    return correct>Math.max(...distractors)*1.8||correct<Math.min(...distractors)*.45;
  });
  report.levels[level]={
    count:questions.length,
    averageStemLength:average(questions.map(question=>question.text.length)),
    averageExplanationLength:average(questions.map(question=>question.explanation.length)),
    cognitiveSkills:new Set(questions.map(question=>question.skill).filter(Boolean)).size,
    possibleLengthCues:lengthCues.length,
    possibleLengthCueIds:lengthCues.map(question=>question.id)
  };
}

report.duplicateOptions=seedQuestions.filter(question=>new Set(question.options.map(option=>option.toLocaleLowerCase('es').trim())).size!==4).length;
report.duplicateTexts=seedQuestions.length-new Set(seedQuestions.map(question=>question.text.toLocaleLowerCase('es').trim())).size;

console.log(JSON.stringify(report,null,2));

'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { esc } = require('./art.cjs');
const questions = require('../practice.json');
const labs = require('../labs.json');
const observations = fs.readdirSync(path.resolve(__dirname, '../../少年AI观察室')).filter(n => /^[0-9]{2}_/.test(n));

function validate(question, sections, number) {
  const text = s => typeof s === 'string' && s.trim().length;
  const q = question;
  if (!q || ![q.question, q.hint, q.why].every(text) || !Array.isArray(q.choices) ||
      q.choices.length !== 3 || !q.choices.every(text) || new Set(q.choices).size !== 3 ||
      !Number.isInteger(q.answer) || !q.choices[q.answer] ||
      !Number.isInteger(q.section) || !sections[q.section]?.num ||
      (q.lab != null && (!Number.isInteger(q.lab) || !labs[q.lab - 1]))) {
    throw new Error('请核对第 ' + number + ' 篇的练习、答案、回看章节和实验编号');
  }
}

function resources(number, lab) {
  const links = [];
  const observation = observations.find(name => name.startsWith(number + '_'));
  if (+number <= 16 && !observation) throw new Error('缺少五图观察 ' + number);
  if (observation) links.push(
    '<a href="../../少年AI观察室/' + encodeURIComponent(observation) + '/index.html#pictures">五图观察 · ' + esc(observation.slice(3)) + '</a>');
  if (lab) {
    const file = lab === 1 ? 'index' : 't' + lab;
    links.push('<a class="experiment" href="../../Python实现/docs/' + file + '.html">实验 T' + lab + ' · ' + esc(labs[lab - 1]) + '</a>');
  }
  if (+number >= 17) {
    const campus = +number <= 20;
    const folder = campus ? 'campus_agent_lab' : 'continuation_mechanisms';
    const title = campus ? '校园助手' : '训练、缓存与专家路由';
    links.push('<a href="../../.site/readmes/Python实现/source/' + folder + '/README.html">Python 实验 · ' + title + '</a>');
  }
  return links.join('');
}

function practice(number, sections) {
  const q = questions[number];
  validate(q, sections, number);
  const section = sections[q.section];
  const options = q.choices.map((choice, i) =>
    '<button type="button" class="choice"><b>' + 'ABC'[i] + '</b>' + esc(choice) + '</button>');
  return `<dialog id="practice" aria-labelledby="question" aria-describedby="prompt">
  <div class="practice-head">
    <strong>第 ${number} 篇　随堂练习</strong><button class="pill" id="practice-close" type="button">关闭</button>
  </div>
  <div class="practice-body">
    <div class="practice-topic">${section.thumbnail || ''}<span>${esc(section.label)}</span></div>
    <h2 id="question">${esc(q.question)}</h2>
    <div class="choices">${options.join('')}</div>
    <p role="status" id="prompt">选一个答案，看看理由。</p>
    <button type="button" id="revisit">回看第 ${section.num} 节</button>
    <nav aria-label="配套学习材料">${resources(number, q.lab)}<a href="../../library.html#interactive">全部练习</a></nav>
  </div>
</dialog>`;
}
module.exports = { practice, validate };

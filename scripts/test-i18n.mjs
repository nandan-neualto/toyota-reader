// Checks the interface languages: every phrase in the code has Hindi and Kannada text with the same {placeholders},
// plurals have both forms, and the lookup rules fall back to English and pick the right plural form.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractMessages} from './extract-messages.mjs';
import {cleanLocale,fill,isLocale,placeholders,pluralCategory,preferredLocale,translate,translatePlural} from '../lib/i18n.mjs';

const load=name=>JSON.parse(readFileSync(new URL(`../messages/${name}.json`,import.meta.url),'utf8'));
const en=load('en'),hi=load('hi'),kn=load('kn');
const scripts={hi:/[ऀ-ॿ]/,kn:/[ಀ-೿]/};
// Names, codes and formats that read the same in every language.
const sameEverywhere=new Set(['Atkinson Hyperlegible, for low vision','EPUB','Hyperlegible','https://','MB','OpenDyslexic','PDF','PDF/EPUB','Sans','Serif','Toyota Industries Group','{count} of {total}','{count} of 30','{finished} of {goal}','{hours} h','{minutes} min','of {total}']);

test('messages/en.json lists every phrase in the code',()=>{
  assert.deepEqual(extractMessages().catalogue,en,'Run: node scripts/extract-messages.mjs');
});

for(const [name,dictionary] of [['Hindi',hi],['Kannada',kn]]){
  const code=name==='Hindi'?'hi':'kn';
  test(`${name} has every phrase, and nothing extra`,()=>{
    assert.deepEqual(Object.keys(en).filter(key=>!(key in dictionary)),[],'missing');
    assert.deepEqual(Object.keys(dictionary).filter(key=>!(key in en)),[],'no longer in the code');
  });
  test(`${name} keeps the same {placeholders} and plural forms`,()=>{
    for(const [key,english] of Object.entries(en)){
      const value=dictionary[key];
      if(typeof english==='object'){
        assert.equal(typeof value,'object',`${key}: needs one and other forms`);
        for(const form of ['one','other']){
          assert.ok(typeof value[form]==='string'&&value[form].trim(),`${key}: empty ${form} form`);
          assert.deepEqual(placeholders(value[form]),placeholders(english.other),`${key} (${form})`);
        }
        // "one" also covers 0 in Hindi and Kannada, so it must show the number rather than say "one".
        if(placeholders(english.other).includes('count'))assert.ok(value.one.includes('{count}'),`${key}: the one form should show {count}`);
      }else{
        assert.ok(typeof value==='string'&&value.trim(),`${key}: empty`);
        assert.deepEqual(placeholders(value),placeholders(key),key);
      }
    }
  });
  test(`${name} text is written in its own script`,()=>{
    const untranslated=Object.entries(dictionary).filter(([key,value])=>!sameEverywhere.has(key)&&!Object.values(typeof value==='object'?value:{value}).every(text=>scripts[code].test(text)));
    assert.deepEqual(untranslated.map(([key])=>key),[]);
  });
}

test('lookups fall back to English and fill placeholders',()=>{
  assert.equal(translate(hi,'hi','Sign in'),hi['Sign in']);
  assert.equal(translate(hi,'hi','A phrase nobody translated'),'A phrase nobody translated');
  assert.equal(translate(hi,'en','Sign in'),'Sign in');
  assert.equal(translate(kn,'kn','Page {page} of {total}',{page:3,total:12}),'ಪುಟ 3 / 12');
  assert.equal(fill('{a} and {b}',{a:'x'}),'x and {b}');
});

test('plurals pick the language’s own form',()=>{
  assert.equal(pluralCategory('hi',0),'one');
  assert.equal(pluralCategory('hi',1),'one');
  assert.equal(pluralCategory('hi',2),'other');
  assert.equal(pluralCategory('kn',5),'other');
  assert.equal(translatePlural(hi,'hi',1,'{count} book','{count} books'),'1 किताब');
  assert.equal(translatePlural(hi,'hi',3,'{count} book','{count} books'),'3 किताबें');
  assert.equal(translatePlural(kn,'kn',3,'{count} book','{count} books'),'3 ಪುಸ್ತಕಗಳು');
  assert.equal(translatePlural(hi,'en',1,'{count} book','{count} books'),'1 book');
  assert.equal(translatePlural({},'hi',2,'{count} book','{count} books'),'2 books');
});

test('languages are chosen from the supported list',()=>{
  assert.ok(isLocale('kn'));
  assert.ok(!isLocale('fr'));
  assert.equal(preferredLocale(['fr-FR','hi-IN','en']),'hi');
  assert.equal(preferredLocale(['de']),'en');
  assert.equal(cleanLocale('hi'),'hi');
  assert.throws(()=>cleanLocale('ja'),/Choose English, Hindi or Kannada/);
});

// أرقام الهواتف: السعودية افتراضيًا، وأي دولة أخرى بكودها — تُحفظ دائمًا بصيغة +كود الدولة
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, isMobilePhone, toWhatsappNumber } from '../src/lib/phone.js';

test('Saudi numbers without a country code stay the default', () => {
  assert.deepEqual(normalizePhone('0551234567'), { value: '+966551234567', type: 'mobile', country: 'SA' });
  assert.equal(normalizePhone('551234567').value, '+966551234567');
  assert.equal(normalizePhone('+966 55 123 4567').value, '+966551234567');
  assert.equal(normalizePhone('00966551234567').value, '+966551234567');
  assert.equal(normalizePhone('٠٥٥١٢٣٤٥٦٧').value, '+966551234567', 'Arabic-Indic digits');
  assert.equal(normalizePhone('0112345678').type, 'landline');
  assert.equal(normalizePhone('920012345').type, 'unified');
});

test('other countries are accepted with their code and validated per country', () => {
  assert.deepEqual(normalizePhone('+201012345678'), { value: '+201012345678', type: 'mobile', country: 'EG' });
  assert.equal(normalizePhone('00201012345678').value, '+201012345678');
  assert.equal(normalizePhone('+20 101 234 5678').value, '+201012345678');
  assert.equal(normalizePhone('+971501234567').country, 'AE');
  assert.equal(normalizePhone('+96550012345').country, 'KW');
  assert.equal(normalizePhone('+20221234567').type, 'landline', 'Cairo landline');
  assert.equal(normalizePhone('+12015550123').type, 'mobile', 'US numbers can be either');
});

test('invalid numbers are rejected', () => {
  assert.equal(normalizePhone('01012345678'), null, 'an Egyptian number without its code is not guessed');
  assert.equal(normalizePhone('+20123'), null);
  assert.equal(normalizePhone('+9665512'), null);
  assert.equal(normalizePhone('hello'), null);
  assert.equal(normalizePhone('+999123456789'), null, 'unknown country code');
});

test('mobile detection and wa.me format work for any country', () => {
  assert.equal(isMobilePhone('+966551234567'), true);
  assert.equal(isMobilePhone('+966112345678'), false);
  assert.equal(isMobilePhone('+201012345678'), true);
  assert.equal(isMobilePhone('+20221234567'), false);
  assert.equal(isMobilePhone('920012345'), false);
  assert.equal(toWhatsappNumber('+201012345678'), '201012345678');
  assert.equal(toWhatsappNumber('+966551234567'), '966551234567');
});

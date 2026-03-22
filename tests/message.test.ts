import assert from 'assert';
import { buildIcebreaker } from '../src/message';

// Test with name
const withName = buildIcebreaker('Saurav');
assert(withName.includes('Hi Saurav'), `Expected message to include "Hi Saurav", got: ${withName}`);
assert(withName.includes('April'), `Expected message to include "April", got: ${withName}`);

// Test without name
const withoutName = buildIcebreaker();
assert(withoutName.startsWith('Hey,'), `Expected message to start with "Hey,", got: ${withoutName}`);
assert(!withoutName.includes('undefined'), `Message should not contain "undefined": ${withoutName}`);

// Test with empty string
const withEmpty = buildIcebreaker('');
assert(withEmpty.startsWith('Hey,'), `Empty name should fall back to no-name template: ${withEmpty}`);

console.log('All message tests passed!');

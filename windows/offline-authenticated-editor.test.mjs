import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openAuthenticatedEditor} from './offline-authenticated-editor.mjs';
test('authenticated editor refuses production and missing workspace',async()=>{
 for(const workspaceId of ['zagorc','',undefined])await assert.rejects(openAuthenticatedEditor({workspaceId}),/ločena testna baza/);
});

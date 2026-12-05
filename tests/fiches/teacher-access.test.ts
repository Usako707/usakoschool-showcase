import assert from "node:assert/strict";
import test from "node:test";

import {
  accountIsVerified,
  canAccessTeacherArea,
  canCreateForumTopic,
  canDownloadForumAttachment,
  canPostForumInteraction,
  canUseTeacherNetwork,
  EXPOSURE_MESSAGE,
  PARENT_EXPOSURE_MESSAGE,
  teacherExposureError,
} from "../../lib/access-policy";

test("l'atelier personnel est ouvert à tout compte connecté", () => {
  assert.equal(canAccessTeacherArea("parent"), true);
  assert.equal(canAccessTeacherArea("teacher"), true);
  assert.equal(canAccessTeacherArea("admin"), true);
});

test("le réseau enseignant reste fermé aux comptes parent", () => {
  assert.equal(canUseTeacherNetwork("parent"), false);
  assert.equal(canUseTeacherNetwork("teacher"), true);
  assert.equal(canUseTeacherNetwork("admin"), true);
});

test("un parent n'est jamais un enseignant vérifié, même avec une date", () => {
  assert.equal(accountIsVerified({ role: "parent", verifiedAt: new Date() }), false);
  assert.equal(accountIsVerified({ role: "teacher", verifiedAt: null }), false);
  assert.equal(accountIsVerified({ role: "teacher", verifiedAt: new Date() }), true);
  assert.equal(accountIsVerified({ role: "admin", verifiedAt: null }), true);
});

test("les échanges sont refusés aux parents et aux enseignants non vérifiés", () => {
  assert.equal(teacherExposureError("parent", null), PARENT_EXPOSURE_MESSAGE);
  assert.equal(teacherExposureError("parent", new Date()), PARENT_EXPOSURE_MESSAGE);
  assert.equal(teacherExposureError("teacher", null), EXPOSURE_MESSAGE);
  assert.equal(teacherExposureError("teacher", new Date()), null);
  assert.equal(teacherExposureError("admin", null), null);
});

test("un parent peut lire et télécharger le forum, pas écrire", () => {
  assert.equal(canCreateForumTopic("parent"), false);
  assert.equal(canPostForumInteraction("parent"), false);
  assert.equal(canDownloadForumAttachment("parent"), true);
  assert.equal(canCreateForumTopic("teacher"), true);
  assert.equal(canPostForumInteraction("teacher"), true);
  assert.equal(canPostForumInteraction("admin"), true);
});

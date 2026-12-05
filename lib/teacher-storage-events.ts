export const TEACHER_STORAGE_CHANGED_EVENT = "usako-teacher-storage-changed";

export function notifyTeacherStorageChanged() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new Event(TEACHER_STORAGE_CHANGED_EVENT));
}

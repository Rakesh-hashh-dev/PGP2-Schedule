// Opening the student app from the admin site.
export const STUDENT_APP = import.meta.env.VITE_STUDENT_APP_URL
  || (import.meta.env.DEV ? 'http://localhost:5701' : 'https://pgp2.termflow.tech');

// The id goes after "#", which browsers never send to the server. The student app
// checks that you're an admin and saves nothing while it shows someone else's view.
export function openStudentApp(student) {
  window.open(`${STUDENT_APP}/#viewAs=${encodeURIComponent(student.user_id)}`, '_blank', 'noopener');
}

// Time Machine: the student app as if it were `at` ("2026-12-28T09:00"), as yourself.
export function openStudentAppAt(at) {
  window.open(`${STUDENT_APP}/#asOf=${encodeURIComponent(at)}`, '_blank', 'noopener');
}

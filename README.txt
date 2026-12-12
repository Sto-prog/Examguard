ExamGuard Background Visibility Refinement

This incremental patch replaces src/styles/student-ambient.css.
It adjusts the workspace background images so they begin beneath the left
sidebar, show more clearly through the translucent navigation rail, and fade
toward the main content. It also provides responsive and reduced-motion rules.

No React logic, API, database, authentication, or image assets are changed.
No database migration or backend restart is required.

Install from the project root:
  unzip -o ~/Downloads/ExamGuard_Background_Visibility_Fix.zip -d .

Then refresh the frontend (restart Vite if necessary).

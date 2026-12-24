// Replica ERP grid, demo only. Component lists per subject, so the same page can
// show two, six or nine component columns without a code change.

export const SUBJECTS = {
  Mathematics: [
    { key: "conceptual_understanding", label: "Conceptual Understanding", max: 5 },
    { key: "spatial_relationships", label: "Spatial Relationships", max: 5 },
    { key: "unit_conversion", label: "Unit Conversion", max: 5 },
    { key: "procedural_ability", label: "Procedural Ability", max: 5 },
    { key: "problem_solving", label: "Problem Solving", max: 5 },
    { key: "mathematical_sensibility", label: "Mathematical Sensibility", max: 5 }
  ],
  English: [
    { key: "reading", label: "Reading", max: 5 },
    { key: "writing", label: "Writing", max: 5 }
  ],
  Science: [
    { key: "conceptual_understanding", label: "Conceptual Understanding", max: 5 },
    { key: "spatial_relationships", label: "Spatial Relationships", max: 5 },
    { key: "unit_conversion", label: "Unit Conversion", max: 5 },
    { key: "procedural_ability", label: "Procedural Ability", max: 5 },
    { key: "problem_solving", label: "Problem Solving", max: 5 },
    { key: "mathematical_sensibility", label: "Mathematical Sensibility", max: 5 },
    { key: "notebook", label: "Notebook", max: 5 },
    { key: "portfolio", label: "Portfolio", max: 5 },
    { key: "lab_work", label: "Lab Work", max: 5 }
  ]
};

export const SESSIONS = ["2026-27", "2025-26"];
export const STREAMS = ["General", "Science", "Commerce"];
export const CLASSES = ["6", "7", "8", "9", "10"];
export const SECTIONS = ["8-A", "8-B", "8-C", "7-A", "7-B", "9-A", "9-B", "10-A"];
export const EXAMS = ["FA-1", "FA-2", "SA-1"];
export const ORDER_BY = ["Roll No", "Admission No", "Name"];

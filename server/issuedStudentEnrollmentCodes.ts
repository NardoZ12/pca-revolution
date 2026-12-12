import hashes from './issuedStudentEnrollmentCodeHashes.json' with { type: 'json' };

export const issuedStudentEnrollmentCodeHashes = new Set<string>(hashes);

export function internshipPreferenceConflict(profile,preferences){
 return profile?.internshipAvailable===false&&!!preferences?.employmentTypes?.includes('internship')
}

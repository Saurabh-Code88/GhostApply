export function pipelineUserId(value) {
  if (typeof value !== 'string' || !/^u_[1-9][0-9]{9,15}_[a-z0-9]{1,12}$/.test(value)) {
    const error = new Error('A valid user ID is required: u_<timestamp>_<random>')
    error.code = 'INVALID_USER_ID'
    throw error
  }
  return value
}

export function userArgument(args) {
  if (args.length !== 1) return pipelineUserId(undefined)
  return pipelineUserId(args[0])
}

/**
 * Atomically presents a token to a family: KEYS[1] family hash; ARGV: presented hash, new hash, now
 * (epoch ms), grace (ms), ttl (s), user-set key prefix, family id; replies `{ 'rotated'|'grace',
 * userId }`, `{ 'reuse' }` (family deleted and removed from the user's set) or `{ 'missing' }`. The
 * user's set key is built inside the script, so it does not support Redis Cluster.
 */
export const ROTATE_REFRESH_SCRIPT = `
local current = redis.call('HGET', KEYS[1], 'cur')
if not current then return { 'missing' } end
local userId = redis.call('HGET', KEYS[1], 'user')
local presented = ARGV[1]
local nowMs = tonumber(ARGV[3])
local userSet = ARGV[6] .. userId
if presented == current then
  redis.call('HSET', KEYS[1], 'prev', current, 'cur', ARGV[2], 'rotatedAt', ARGV[3])
  redis.call('EXPIRE', KEYS[1], ARGV[5])
  redis.call('EXPIRE', userSet, ARGV[5])
  return { 'rotated', userId }
end
local previous = redis.call('HGET', KEYS[1], 'prev')
local rotatedAt = tonumber(redis.call('HGET', KEYS[1], 'rotatedAt'))
if previous and presented == previous and rotatedAt and (nowMs - rotatedAt) <= tonumber(ARGV[4]) then
  return { 'grace', userId }
end
redis.call('DEL', KEYS[1])
redis.call('SREM', userSet, ARGV[7])
return { 'reuse' }
`;

/**
 * KEYS[1] is the user's set of families, ARGV[1] the family key prefix; deletes every family and
 * the set.
 */
export const REVOKE_ALL_REFRESH_SCRIPT = `
local familyIds = redis.call('SMEMBERS', KEYS[1])
for _, familyId in ipairs(familyIds) do
  redis.call('DEL', ARGV[1] .. familyId)
end
redis.call('DEL', KEYS[1])
return #familyIds
`;

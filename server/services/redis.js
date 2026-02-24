import { Redis } from '@upstash/redis';

let redisClient = null;

// Initialize Redis client
export const initRedis = async () => {
  try {
    redisClient = new Redis({
      url: process.env.UPSTASH_URL,
      token: process.env.UPSTASH_TOKEN,
      // Upstash is HTTP-based: no TCP socket, no reconnection strategy needed,
      // no event listeners for error/connect — handled automatically.
    });

    console.log('Redis client initialized');
    return redisClient;
  } catch (error) {
    console.error('Failed to connect to Redis:', error);
    // Don't throw - app can work without Redis (degraded mode)
    return null;
  }
};

// Get Redis client
export const getRedis = () => {
  return redisClient;
};

// Presence management functions
export const setPresence = async (userId, status, expiresAt = null) => {
  if (!redisClient) return null;
  
  try {
    const key = `presence:${userId}`;
    const data = {
      status,
      expires_at: expiresAt ? expiresAt.toISOString() : null,
      updated_at: new Date().toISOString()
    };
    
    if (expiresAt) {
      const ttl = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
      await redisClient.set(key, data, { ex: ttl });
    } else {
      await redisClient.set(key, data);
    }
    
    return data;
  } catch (error) {
    console.error('Error setting presence:', error);
    return null;
  }
};

// Get presence
export const getPresence = async (userId) => {
  if (!redisClient) return null;
  
  try {
    const key = `presence:${userId}`;
    const data = await redisClient.get(key);
    
    if (!data) return null;
    
    const parsed = data; // @upstash/redis auto-deserializes JSON
    
    // Check if expired
    if (parsed.expires_at && new Date(parsed.expires_at) < new Date()) {
      await redisClient.del(key);
      return null;
    }
    
    return parsed;
  } catch (error) {
    console.error('Error getting presence:', error);
    return null;
  }
};

// Get multiple presences
export const getMultiplePresences = async (userIds) => {
  if (!redisClient) return {};
  
  try {
    const keys = userIds.map(id => `presence:${id}`);
    const values = await redisClient.mget(...keys);
    
    const presences = {};
    userIds.forEach((userId, index) => {
      if (values[index]) {
        try {
          const parsed = values[index]; // already deserialized by @upstash/redis
          // Check expiration
          if (!parsed.expires_at || new Date(parsed.expires_at) >= new Date()) {
            presences[userId] = parsed;
          }
        } catch (e) {
          // Invalid value, skip
        }
      }
    });
    
    return presences;
  } catch (error) {
    console.error('Error getting multiple presences:', error);
    return {};
  }
};

// Clear presence
export const clearPresence = async (userId) => {
  if (!redisClient) return;
  
  try {
    const key = `presence:${userId}`;
    await redisClient.del(key);
  } catch (error) {
    console.error('Error clearing presence:', error);
  }
};

// Check if presence overrides calendar (FREE_NOW, FREE)
export const isPresenceOverride = (presence) => {
  if (!presence) return false;
  return presence.status === 'FREE_NOW' || presence.status === 'FREE';
};

// Publish presence update to Redis pub/sub
export const publishPresenceUpdate = async (userId, presence) => {
  if (!redisClient) return;
  
  try {
    await redisClient.publish(
      'presence:updates',
      { userId, presence }
    );
  } catch (error) {
    console.error('Error publishing presence update:', error);
  }
};

export default redisClient;

import { Redis } from "@upstash/redis"
import { config } from "@/lib/config"

const { upstashRedisRestUrl: url, upstashRedisRestToken: token } = config

export const redis = url && token ? new Redis({ url, token }) : null

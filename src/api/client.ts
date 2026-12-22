import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "../config";
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from "./tokens";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // a hung request must not block later saves
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

let refreshing: Promise<string> | null = null;

// Refresh tokens are single-use, so concurrent 401s must share one refresh call.
function refreshAccessToken(): Promise<string> {
  refreshing ??= (async () => {
    const used = getRefreshToken();
    if (!used) throw new Error("No refresh token");
    try {
      const res = await axios.post(`${API_BASE_URL}/auth/refresh-token`, { refreshToken: used });
      const { accessToken, refreshToken } = res.data.data;
      setTokens(accessToken, refreshToken);
      return accessToken as string;
    } catch (error) {
      // Another tab may have already used this token and stored a new pair.
      const current = getAccessToken();
      if (current && getRefreshToken() !== used) return current;
      throw error;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    if (error.response?.status !== 401 || !config || config._retried || config.url?.includes("/auth/login")) {
      return Promise.reject(error);
    }

    config._retried = true;
    try {
      await refreshAccessToken();
    } catch (refreshError) {
      // Only end the session if the server rejected it, not on a network failure.
      const status = (refreshError as AxiosError).response?.status;
      if (!getRefreshToken() || status === 400 || status === 401) {
        clearTokens();
        window.dispatchEvent(new Event("auth:expired"));
      }
      return Promise.reject(error);
    }
    return apiClient(config);
  }
);

export default apiClient;

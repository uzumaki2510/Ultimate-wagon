import apiClient from "./client";
import { Wagon } from "@/types";

export const wagonApi = {
  createWagon: async (wagon: Partial<Wagon>) => {
    const response = await apiClient.post("/wagons", wagon);
    return response.data;
  },

  getWagons: async () => {
    // The server returns at most 100 per page, so fetch every page.
    const all: any[] = [];
    for (let page = 1; ; page++) {
      const { data } = await apiClient.get("/wagons", { params: { page, limit: 100, sort: "-createdAt,_id" } });
      all.push(...data.data);
      if (!data.pagination?.hasNextPage) break;
    }
    return { data: Array.from(new Map(all.map((w) => [w._id, w])).values()) };
  },

  updateWagon: async (id: string, patch: Partial<Wagon>) => {
    const response = await apiClient.put(`/wagons/${id}`, patch);
    return response.data;
  },

  getDeletedWagons: async () => {
    const response = await apiClient.get("/wagons/deleted");
    return response.data;
  },

  restoreWagon: async (id: string) => {
    const response = await apiClient.put(`/wagons/${id}/restore`);
    return response.data;
  },

  permanentlyDeleteWagon: async (id: string) => {
    const response = await apiClient.delete(`/wagons/${id}/permanent`);
    return response.data;
  },

  deleteWagon: async (id: string) => {
    const response = await apiClient.delete(`/wagons/${id}`);
    return response.data;
  },
};

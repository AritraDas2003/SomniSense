const configuredMockMode = import.meta.env?.VITE_USE_MOCK_API

// Use the Spring Boot backend unless mock mode is explicitly enabled.
export const useMockApi = configuredMockMode === 'true'
export const apiBaseUrl = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'

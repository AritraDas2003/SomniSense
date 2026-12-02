package com.somnisense.backend.prediction.dto;

import java.util.UUID;

/** The staff member who reviewed a window. The username is null only if the account could not be resolved. */
public record ReviewerInfo(UUID id, String username) {
}

//! 原生输入预测只传递开关与生效的供应商 ID，不传地址、凭据或模型。

use crate::settings::BackendSettings;
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RuntimeSettings {
    pub enhancements_enabled: bool,
    pub codex_app_native_predictions: bool,
    pub native_predictions_local_api_configured: bool,
    pub native_predictions_provider_id: Option<String>,
}

pub(crate) fn runtime_settings(settings: &BackendSettings) -> RuntimeSettings {
    let home = crate::codex_home::default_codex_home_dir();
    let config = (settings.enhancements_enabled && settings.codex_app_native_predictions)
        .then(|| std::fs::read_to_string(home.join("config.toml")).ok())
        .flatten();
    runtime_settings_from_config(settings, config.as_deref().unwrap_or_default())
}

fn runtime_settings_from_config(settings: &BackendSettings, config: &str) -> RuntimeSettings {
    let provider = crate::native_fast::custom_responses_provider(config).map(|(id, _)| id);
    RuntimeSettings {
        enhancements_enabled: settings.enhancements_enabled,
        codex_app_native_predictions: settings.codex_app_native_predictions,
        native_predictions_local_api_configured: provider.is_some(),
        native_predictions_provider_id: provider,
    }
}

/// 任一原生模块补丁开启时才需要模块补丁通道。
pub(crate) fn native_modules_requested(settings: &BackendSettings) -> bool {
    settings.native_model_modules_requested()
        && (settings.codex_app_native_fast_unlock
            || runtime_settings(settings).native_predictions_local_api_configured)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const CUSTOM: &str = r#"model_provider = "cmaggregate"
[model_providers.cmaggregate]
base_url = "http://127.0.0.1:3425/v1"
wire_api = "responses"
experimental_bearer_token = "test-only"
requires_openai_auth = true
"#;

    #[test]
    fn both_auth_modes_expose_only_flags_and_selected_provider() {
        let mut settings = BackendSettings::default();
        assert!(!settings.codex_app_native_predictions);
        assert!(!native_modules_requested(&settings));
        settings.codex_app_native_predictions = true;
        assert!(settings.native_model_modules_requested());
        settings.enhancements_enabled = false;
        assert!(!native_modules_requested(&settings));
        settings.enhancements_enabled = true;
        assert_eq!(
            serde_json::to_value(runtime_settings_from_config(&settings, CUSTOM)).unwrap(),
            json!({
                "enhancementsEnabled": true,
                "codexAppNativePredictions": true,
                "nativePredictionsLocalApiConfigured": true,
                "nativePredictionsProviderId": "cmaggregate",
            })
        );
        for id in ["another", "amazon-bedrock", "amazonBedrock"] {
            for auth in ["true", "false"] {
                let config = CUSTOM.replace("true", auth).replace("cmaggregate", id);
                let projected = runtime_settings_from_config(&settings, &config);
                assert_eq!(projected.native_predictions_provider_id.as_deref(), Some(id));
            }
        }
        settings.codex_app_native_predictions = false;
        settings.codex_app_native_fast_unlock = true;
        assert!(native_modules_requested(&settings));
    }

    #[test]
    fn inactive_entries_and_invalid_config_never_select_a_provider() {
        let mut settings = BackendSettings::default();
        settings.enhancements_enabled = true;
        settings.codex_app_native_predictions = true;
        for config in [
            "model_provider = 'missing'".to_owned(),
            "model_provider = 'missing'\n[model_providers]".to_owned(),
            "model_provider = 'empty'\n[model_providers.empty]".to_owned(),
            "model_provider = 'other'\n[model_providers]\nother = 'not a table'".to_owned(),
            format!("profile='test'\n{CUSTOM}\n[profiles.test]\nmodel_provider='missing'"),
            CUSTOM.replacen("cmaggregate", "openai", 1),
            CUSTOM.replace("cmaggregate", "OpenAI"),
            CUSTOM.replacen("cmaggregate", "unknown", 1),
            CUSTOM.replace("true", "\"true\""),
            CUSTOM.replace("responses", "chat"),
            format!("profile='official'\n{CUSTOM}\n[profiles.official]\nmodel_provider='openai'"),
            String::new(),
        ] {
            let result = runtime_settings_from_config(&settings, &config);
            assert!(!result.native_predictions_local_api_configured);
            assert!(result.native_predictions_provider_id.is_none());
        }
    }
}

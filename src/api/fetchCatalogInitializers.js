import { executeWithDetailedHandling } from "../helpers/execute_helper.js";
import RequestBuilder from "../utils/request_builder.js";
import ConfigurationManager from "../utils/config_manager.js";
import { NotFoundError } from "../helpers/execute_helper.js";
import Logger from "../utils/logger.js";

const extension = ConfigurationManager.getAlgorithmSetting.vinted_api_domain_extension

/**
 * Fetch all catalog categories from Vinted
 * @param {Object} params - Parameters for fetching catalog categories
 * @param {string} params.cookie - Cookie for authentication.
 * @returns {Promise<Object>} - Promise resolving to the fetched catalog categories
 */
export async function fetchCatalogInitializer({ cookie }) {
    return await executeWithDetailedHandling(async () => {
        const url = `https://www.vinted.${extension}/api/v2/catalog/initializers`;

        Logger.info(`Raw cookie: ${cookie}`);
        
        // Extract token from cookie string (format: "access_token_web=<token>")
        let token = cookie;
        if (cookie && cookie.includes('=')) {
            token = cookie.split('=')[1];
        }
        
        Logger.info(`Extracted token (first 100 chars): ${token ? token.substring(0, 100) : 'EMPTY'}`);
        Logger.info(`Authorization header will be: Bearer ${token ? token.substring(0, 30) + '...' : 'EMPTY'}`);
        
        const response = await RequestBuilder.get(url)
                        .setNextProxy()
                        .setHeaders({ "Authorization": `Bearer ${token}` })
                        .send();

        if (!response.success) {
            Logger.error(`Catalog initializer failed with status: ${response.code}`);
            throw new NotFoundError("Error fetching catalog items.");
        }

        Logger.info(`Catalog initializer response: success=${response.success}, data type=${typeof response.data}, data keys=${response.data ? Object.keys(response.data).join(', ') : 'null'}`);
        
        // Try to extract catalogs from the response - handle different possible structures
        let catalogs = response.data?.dtos;
        if (!catalogs && response.data?.catalogs) {
            catalogs = response.data.catalogs;
            Logger.info(`Using response.data.catalogs for catalogs`);
        }
        if (!catalogs && Array.isArray(response.data)) {
            catalogs = response.data;
            Logger.info(`Using response.data directly as catalogs array`);
        }
        if (!catalogs && response.data?.categories) {
            catalogs = response.data.categories;
            Logger.info(`Using response.data.categories for catalogs`);
        }
        
        if (!catalogs) {
            const dataStr = JSON.stringify(response.data).substring(0, 500);
            Logger.error(`Cannot find catalogs in response. Full response: ${dataStr}`);
            throw new Error("Cannot find catalogs in response");
        }

        Logger.info(`Successfully extracted ${catalogs.length || 'unknown'} catalogs from response`);
        return { data: { catalogs: catalogs } };
    });
}
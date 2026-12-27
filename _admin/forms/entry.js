import {mountStaticAdmin} from '../../_includes/dust-wave-platform/packages/admin-shell/src/passwordless-entry.js';

export const dashboard=await mountStaticAdmin({origin:ADMIN_API,action:'zema_admin'});

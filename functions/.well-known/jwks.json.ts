import { 构建NovaJwks, onRequestOptions as novaJwksOptions } from '../api/nova-jwks';

export const onRequestGet = ({ env }: { env: { NOVA_TOKEN_PRIVATE_JWK?: string } }) => 构建NovaJwks(env);
export const onRequestOptions = novaJwksOptions;

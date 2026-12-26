export const sampleBefore = `import { getUser } from "./users";

export async function loadProfile(id) {
  const user = await getUser(id);
  const posts = await getPosts(id);

  if (!user) {
    return null;
  }

  return {
    name: user.name,
    joined: user.createdAt,
    posts: posts,
  };
}

export function formatName(user) {
  return user.first + " " + user.last;
}
`;

export const sampleAfter = `import { getPosts } from "./posts";
import { getUser } from "./users";

export async function loadProfile(id) {
  const [user, posts] = await Promise.all([getUser(id), getPosts(id)]);

  if (!user) {
    throw new NotFoundError("user", id);
  }

  return {
    name: user.name,
    joined: user.createdAt,
    posts,
  };
}

export function formatName(user) {
  return \`\${user.first} \${user.last}\`;
}
`;

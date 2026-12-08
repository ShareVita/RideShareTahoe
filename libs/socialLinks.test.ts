import { socialHref, type SocialKind } from './socialLinks';

describe('socialHref', () => {
  // Shapes taken from what members typed into production profiles.
  it.each<[SocialKind, string | null, string | null]>([
    ['instagram', 'https://instagram.com/jane', 'https://instagram.com/jane'],
    ['instagram', '@jane.skis', 'https://www.instagram.com/jane.skis'],
    ['instagram', 'jane_skis', 'https://www.instagram.com/jane_skis'],
    ['instagram', 'Instagram.com/jane/', 'https://Instagram.com/jane/'],
    ['linkedin', 'www.linkedin.com/in/jane-doe-1234', 'https://www.linkedin.com/in/jane-doe-1234'],
    ['linkedin', 'in/janedoe', 'https://www.linkedin.com/in/janedoe'],
    ['facebook', '  @jane.doe ', 'https://www.facebook.com/jane.doe'],
    ['airbnb', 'airbnb.com/h/tahoe-cabin', 'https://airbnb.com/h/tahoe-cabin'],
    // Nothing to link to.
    ['facebook', 'Jane Doe', null],
    ['facebook', 'jane.doe@gmail.com', null],
    ['facebook', 'facebook.com', null],
    ['airbnb', 'N/A', null],
    ['airbnb', 'janedoe', null],
    ['instagram', '', null],
    ['instagram', null, null],
    // Only web links, never a script.
    ['instagram', 'javascript:alert(1)', null],
  ])('%s %p → %p', (kind, value, expected) => {
    expect(socialHref(kind, value)).toBe(expected);
  });
});

import { summarizeChainControls } from './roads';

const control = (
  route: string,
  locationName: string,
  status: string,
  latitude = '39.3',
  inService = 'true'
) => ({ location: { route, locationName, latitude }, inService, statusData: { status } });

describe('summarizeChainControls', () => {
  it('reports the worst control on each route, where it is', () => {
    const roads = summarizeChainControls([
      control('I-80', 'Colfax', 'R-1'),
      control('I-80', 'Kingvale - Donner Lake', 'R-2'),
      control('I-80', 'Truckee', 'R-0'),
      control('US-50', 'Twin Bridges', 'R-0'),
    ]);
    expect(roads.find((road) => road.route === 'I-80')).toEqual({
      route: 'I-80',
      control: 'R-2',
      where: 'Kingvale to Donner Lake',
    });
    expect(roads.find((road) => road.route === 'US-50')).toEqual({
      route: 'US-50',
      control: null,
      where: null,
    });
  });

  it('treats a closure as worse than R-3 and names District 10 places in title case', () => {
    const roads = summarizeChainControls([
      control('SR-88', 'KIRKWOOD - CARSON SPUR', 'R-3', '38.70'),
      control('SR-88', 'RED LAKE CREEK - CARSON PASS', 'ROAD CLOSED', '38.71'),
    ]);
    expect(roads.find((road) => road.route === 'SR-88')).toEqual({
      route: 'SR-88',
      control: 'Closed',
      where: 'Red Lake Creek to Carson Pass',
    });
  });

  it('ignores controls out of service and SR-89 away from the ski areas', () => {
    const roads = summarizeChainControls([
      control('US-50', 'Meyers', 'R-2', '38.85', 'false'),
      // Closed most winters, south of Markleeville.
      control('SR-89', 'MONITOR PASS', 'ROAD CLOSED', '38.660550'),
      // North of Truckee, toward Sierraville.
      control('SR-89', 'Little Truckee Summit', 'R-2', '39.505260'),
      control('SR-89', 'Emerald Bay', 'R-1', '38.951367'),
    ]);
    expect(roads.find((road) => road.route === 'US-50')?.control).toBeNull();
    expect(roads.find((road) => road.route === 'SR-89')).toEqual({
      route: 'SR-89',
      control: 'R-1',
      where: 'Emerald Bay',
    });
  });
});
